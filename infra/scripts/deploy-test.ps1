# 시연(test) 첫 배포 · 교체 배포 · 되돌리기 — 담당 PC에서 좁은 시연 실행 프로필로 돈다.
# 입력은 게시 워크플로가 낸 이미지 지문 하나. 기본은 미리보기(읽기만)이고, -Execute 를 붙여야 바꾼다.
# 하는 일: 계정 · 환경 대조 → 지문의 커밋과 화면 묶음 확인 → 서버 스크립트 올림 → 배포 문서 실행(서버 컨테이너 교체)
#        → 화면 묶음 복사 · 무효화 → 배포 지문 기록 → 바깥 확인. 실패하면 -Rollback(직전 지문)으로 같은 명령.
# 하지 않는 일: DB 변경 파일 적용(담당이 db-first-setup.ps1 -Stage migrate — 변경 파일용 비밀번호는 이 프로필이 읽지 못함),
#              비밀값 읽기 · 출력, 운영(prod).
# 예) powershell -NoProfile -File infra/scripts/deploy-test.ps1 -Env test -Profile <시연 실행 프로필> -AccountLast4 1234 -ImageDigest sha256:<64자리>
[CmdletBinding()]
param(
    [Alias('Env')][string]$Environment,
    [string]$Profile,
    [string]$AccountLast4,
    [string]$ImageDigest,
    [switch]$Rollback,
    [switch]$Bootstrap,
    [switch]$Seed,
    [string]$Round,
    [switch]$Execute
)
$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
. (Join-Path $PSScriptRoot 'lib/demo-common.ps1')

$script:RenderEnvPath = 'infra/scripts/render-env.sh'
$script:DeployDocument = 'mk1-test-deploy'

function Get-DeployPlan {
    param([hashtable]$Options)
    Assert-DemoEnvName $Options.Environment
    Assert-DemoProfile $Options.Profile
    # 서버의 설치 명령(같은 이미지 · --mlaa.bootstrap.run=first-admin)은 있다. 이 단계를 여는 데 남은 것: 배포 문서의 일회용 컨테이너 단계 ·
    # 첫 관리자 이름 · 주소의 SSM 이름(/mlaa/test/bootstrap/*) · 서버 역할의 그 이름 읽기 권한(시연 인프라 묶음 승인 대상)
    if ($Options.Bootstrap) { throw '-Bootstrap(첫 서비스 관리자 설치)은 아직 구현 전이다 — 서버의 설치 명령은 있고, 배포 문서의 일회용 컨테이너 단계 · SSM 이름 · 서버 역할 읽기 권한이 들어온 뒤 연다' }
    if ($Options.Seed) { throw '-Seed(시연 씨앗 회차)는 아직 구현 전이다 — 씨앗 실행 명령 · 입력 위치 · 서버 역할 읽기 권한이 들어온 뒤 연다' }
    if ($Options.Rollback -and $Options.ImageDigest) { throw '-Rollback 은 직전 지문을 스스로 읽는다 — -ImageDigest 와 함께 주지 않는다' }
    if (-not $Options.Rollback) { Assert-ImageDigest $Options.ImageDigest }

    $cfg = Read-DemoEnvFile $Options.RepoRoot $Options.Environment
    $account = Assert-DemoAccount -Profile $Options.Profile -AccountLast4 $Options.AccountLast4
    $p = $Options.Profile
    $configAccount = Get-DemoConfigValue -Name 'account-id' -Profile $p
    if ($configAccount -ne $account) { throw '설정 값 account-id 가 로그인한 계정과 다르다 — 다른 계정의 시연 자원이다. 멈춘다' }

    $repoUri = Get-DemoConfigValue -Name 'ecr-repo-uri' -Profile $p
    $bundles = Get-DemoConfigValue -Name 'bundles-bucket' -Profile $p
    $webBucket = Get-DemoConfigValue -Name 'web-bucket' -Profile $p
    $distribution = Get-DemoConfigValue -Name 'distribution-id' -Profile $p
    $instance = Get-DemoConfigValue -Name 'server-instance-id' -Profile $p
    $document = Get-DemoConfigValue -Name 'deploy-document' -Profile $p
    $deployed = Get-DemoConfigValue -Name 'deployed-image' -Profile $p -Optional
    $previous = Get-DemoConfigValue -Name 'previous-image' -Profile $p -Optional

    if ($repoUri -notmatch '/mk1-test-api$') { throw '이미지 저장소가 시연 저장소(mk1-test-api)가 아니다' }
    foreach ($b in @($bundles, $webBucket)) { if ($b -notmatch '^mk1-test-[a-z0-9.-]+$') { throw "버킷 이름이 시연 앞머리(mk1-test-)가 아니다: $b" } }
    if ($document -ne $script:DeployDocument) { throw "배포 문서 이름이 $($script:DeployDocument)가 아니다" }
    if ($instance -notmatch '^i-[0-9a-f]{8,17}$') { throw '서버 ID 형식이 아니다' }

    $digest = $Options.ImageDigest
    if ($Options.Rollback) {
        if ([string]::IsNullOrWhiteSpace($previous) -or $previous -eq 'none') { throw '되돌릴 직전 지문(config/previous-image)이 없다' }
        $digest = $previous
        Assert-ImageDigest $digest
    }

    # 지문의 커밋(태그 = 커밋 전체 해시)과 그 커밋의 화면 묶음 · 게시 기록이 있어야 한다
    $tags = Invoke-DemoAws -Arguments @('ecr', 'describe-images', '--repository-name', 'mk1-test-api', '--image-ids', "imageDigest=$digest", '--query', 'imageDetails[0].imageTags') -Profile $p
    $commit = @(($tags -split '\s+') | Where-Object { $_ -match '^[a-f0-9]{40}$' }) | Select-Object -First 1
    if (-not $commit) { throw '이 지문의 이미지에 커밋 태그가 없다 — 게시 워크플로가 올린 이미지인지 확인한다' }
    $releaseText = Invoke-DemoAws -Arguments @('s3', 'cp', "s3://$bundles/web/$commit/release.json", '-') -Profile $p
    try { $release = $releaseText | ConvertFrom-Json } catch { throw '게시 기록(release.json)을 읽지 못했다' }
    if ($release.digest -ne $digest -or $release.commit -ne $commit) { throw '게시 기록의 커밋 · 지문이 입력과 다르다 — 화면과 서버가 다른 판이 된다. 멈춘다' }

    $renderFull = Join-Path $Options.RepoRoot $script:RenderEnvPath
    Assert-CommittedFile $Options.RepoRoot $script:RenderEnvPath

    return [pscustomobject]@{
        Account = $account; Profile = $p; Host = [string]$cfg.'mk1:host'
        Digest = $digest; Commit = $commit; Deployed = $deployed; Previous = $previous
        RepoUri = $repoUri; Bundles = $bundles; WebBucket = $webBucket; Distribution = $distribution
        Instance = $instance; Document = $document
        RenderEnv = $renderFull; RenderEnvSha = (Get-FileSha256 $renderFull)
        Rollback = [bool]$Options.Rollback
    }
}

function Show-DeployPlan {
    param($Plan, [bool]$Execute)
    $now = $Plan.Deployed; if (-not $now) { $now = '(없음 — 첫 배포)' }
    $kind = '교체 배포'; if (-not $Plan.Deployed) { $kind = '첫 배포' }; if ($Plan.Rollback) { $kind = '되돌리기(직전 지문)' }
    $rows = @(
        @('종류', $kind),
        @('새 이미지 지문', $Plan.Digest),
        @('커밋', $Plan.Commit),
        @('지금 배포된 지문', $now),
        @('서버', $Plan.Instance),
        @('화면 버킷 · 배포', "$($Plan.WebBucket) · $($Plan.Distribution)"),
        @('서버 스크립트', "$($script:RenderEnvPath) sha256 $($Plan.RenderEnvSha)")
    )
    $changes = @(
        "s3://$($Plan.Bundles)/infra/render-env.sh 를 위 판으로 올림",
        "배포 문서 $($Plan.Document) 실행 → 서버 컨테이너를 새 지문으로 교체(시동 확인 실패면 서버가 직전 컨테이너로 되살림)",
        "화면: s3://$($Plan.Bundles)/web/$($Plan.Commit)/ → s3://$($Plan.WebBucket)/ 동기화(지운 파일도 지움, release.json 제외)",
        "CloudFront 무효화 /* ($($Plan.Distribution))",
        "config/previous-image ← $now · config/deployed-image ← 새 지문 (이름표 mk1:project · mk1:env · mk1:managed-by)",
        "바깥 확인: https://$($Plan.Host)/ = 200 · https://$($Plan.Host)/api/v1/me = 401"
    )
    Write-DemoPlan -Title "시연 배포 미리보기" -Account $Plan.Account -Profile $Plan.Profile -Rows $rows -Changes $changes -Execute $Execute
}

function Set-DeployMarker {
    param($Plan, [string]$Name, [string]$Value, [bool]$Exists)
    $base = @('ssm', 'put-parameter', '--name', "/mlaa/test/config/$Name", '--type', 'String', '--value', $Value)
    if ($Exists) {
        $null = Invoke-DemoAws -Arguments ($base + @('--overwrite')) -Profile $Plan.Profile
    } else {
        $null = Invoke-DemoAws -Arguments ($base + @('--tags', 'Key=mk1:project,Value=mlaa', 'Key=mk1:env,Value=test', 'Key=mk1:managed-by,Value=script')) -Profile $Plan.Profile
    }
}

function Get-HttpStatus([string]$Url) {
    try {
        $r = Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec 15 -MaximumRedirection 0
        return [int]$r.StatusCode
    } catch {
        if ($_.Exception.Response) { return [int]$_.Exception.Response.StatusCode }
        return 0
    }
}

function Test-DeployOutside {
    param($Plan, [int]$Attempts = 12)
    for ($i = 0; $i -lt $Attempts; $i++) {
        $root = Get-HttpStatus "https://$($Plan.Host)/"
        $me = Get-HttpStatus "https://$($Plan.Host)/api/v1/me"
        if ($root -eq 200 -and $me -eq 401) { return "화면 200 · /api/v1/me 401" }
        Start-Sleep -Seconds 10
    }
    throw "바깥 확인 실패(화면 $root · /api/v1/me $me). 되돌리기: 같은 명령에 -ImageDigest 대신 -Rollback"
}

function Invoke-DeployTest {
    param([hashtable]$Options)
    $plan = Get-DeployPlan $Options
    Show-DeployPlan $plan $Options.Execute
    if (-not $Options.Execute) { return $plan }
    $p = $plan.Profile

    Write-Host '1) 서버 스크립트 올림'
    $null = Invoke-DemoAws -Arguments @('s3', 'cp', $plan.RenderEnv, "s3://$($plan.Bundles)/infra/render-env.sh", '--only-show-errors') -Profile $p
    Write-Host '2) 서버 교체'
    $cmd = Invoke-DemoAws -Arguments @('ssm', 'send-command', '--document-name', $plan.Document, '--instance-ids', $plan.Instance,
        '--parameters', "ImageDigest=$($plan.Digest)", '--comment', "mk1 test deploy $($plan.Commit.Substring(0, 12))", '--query', 'Command.CommandId') -Profile $p
    Wait-DemoCommand -Profile $p -Instance $plan.Instance -CommandId $cmd
    Write-Host '3) 화면 묶음 복사'
    $null = Invoke-DemoAws -Arguments @('s3', 'sync', "s3://$($plan.Bundles)/web/$($plan.Commit)/", "s3://$($plan.WebBucket)/", '--delete', '--exclude', 'release.json', '--only-show-errors') -Profile $p
    Write-Host '4) 무효화'
    $inv = Invoke-DemoAws -Arguments @('cloudfront', 'create-invalidation', '--distribution-id', $plan.Distribution, '--paths', '/*', '--query', 'Invalidation.Id') -Profile $p
    Write-Host "   무효화 $inv"
    Write-Host '5) 배포 지문 기록'
    if ($plan.Deployed) { Set-DeployMarker $plan 'previous-image' $plan.Deployed ([bool]$plan.Previous) }
    Set-DeployMarker $plan 'deployed-image' $plan.Digest ([bool]$plan.Deployed)
    Write-Host '6) 바깥 확인'
    $result = Test-DeployOutside $plan
    Write-Host "끝: $result · 배포 지문 $($plan.Digest) · 되돌릴 곳 $($plan.Deployed)"
    return $plan
}

if ($MyInvocation.InvocationName -ne '.') {
    $null = Invoke-DeployTest @{
        RepoRoot = $repoRoot; Environment = $Environment; Profile = $Profile; AccountLast4 = $AccountLast4
        ImageDigest = $ImageDigest; Rollback = [bool]$Rollback; Bootstrap = [bool]$Bootstrap; Seed = [bool]$Seed
        Round = $Round; Execute = [bool]$Execute
    }
}
