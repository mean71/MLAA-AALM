# 시연(test) 첫 배포 · 교체 배포 · 되돌리기 — 담당 PC에서 좁은 시연 실행 프로필로 돈다.
# 입력은 게시 워크플로가 낸 이미지 지문 하나. 기본은 미리보기(읽기만)이고, -Execute 를 붙여야 바꾼다.
# 하는 일: 계정 · 환경 대조 → 지문의 커밋과 화면 묶음 확인 → 서버 스크립트 올림 → 배포 문서 실행(서버 컨테이너 교체)
#        → 화면 묶음 복사 · 무효화 → 배포 지문 기록 → 바깥 확인. 실패하면 -Rollback(직전 지문)으로 같은 명령.
# 하지 않는 일: DB 변경 파일 적용(담당이 db-first-setup.ps1 -Stage migrate — 변경 파일용 비밀번호는 이 프로필이 읽지 못함),
#              비밀값 읽기 · 출력, 운영(prod).
# 예) powershell -NoProfile -File infra/scripts/deploy-test.ps1 -Env test -Profile <시연 실행 프로필> -AccountLast4 1234 -ImageDigest sha256:<64자리>
# 에이전트 발견 경로 확인(-AgentEntry Skip · Off · On, 기본 Skip): 바깥 확인 뒤 7)로 본다 — 모드의 뜻은 lib/outside-check.ps1 머리.
#   앞단에 발견 경로가 들어간 뒤로는 입구 상태대로 Off 또는 On을 준다. 앞단 · nginx만 바꾼 뒤에는 check-outside.ps1을 혼자 돌린다.
# 첫 서비스 관리자 설치(-Bootstrap, 첫 배포 뒤 한 번): 지금 배포된 지문의 이미지를 서버가 일회용 컨테이너로 설치 명령 한 번 돌린다
#   (같은 배포 문서의 방식 bootstrap). 첫 관리자 이름 · 주소는 서버가 SSM bootstrap/name · email 에서 직접 읽는다 — 이 프로필은 이름이 있는지만 본다.
#   링크를 다시 보내려면 -Bootstrap -Resend. 종료 코드: 0 끝남 · 1 멈춤(바뀐 것 없음) · 2 메일 실패(만든 것은 남음) · 3 시작하지 않음 · 그 밖 실패
# 예) powershell -NoProfile -File infra/scripts/deploy-test.ps1 -Env test -Profile <시연 실행 프로필> -AccountLast4 1234 -Bootstrap
[CmdletBinding()]
param(
    [Alias('Env')][string]$Environment,
    [string]$Profile,
    [string]$AccountLast4,
    [string]$ImageDigest,
    [switch]$Rollback,
    [switch]$Bootstrap,
    [switch]$Resend,
    [switch]$Seed,
    [string]$Round,
    [string]$AgentEntry = 'Skip',
    [switch]$Execute
)
$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
. (Join-Path $PSScriptRoot 'lib/demo-common.ps1')
. (Join-Path $PSScriptRoot 'lib/outside-check.ps1')

$script:RenderEnvPath = 'infra/scripts/render-env.sh'
$script:DeployDocument = 'mk1-test-deploy'
$script:BootstrapNames = @('/mlaa/test/bootstrap/name', '/mlaa/test/bootstrap/email')
$script:PutValueScript = 'infra/scripts/put-config-value.ps1'

function Get-DeployPlan {
    param([hashtable]$Options)
    Assert-DemoEnvName $Options.Environment
    Assert-DemoProfile $Options.Profile
    if ($Options.Resend) { throw '-Resend 는 -Bootstrap 과 함께만 준다(첫 관리자 링크 다시 보내기)' }
    if ($Options.Seed) { throw '-Seed(시연 씨앗 회차)는 아직 구현 전이다 — 씨앗 실행 명령 · 입력 위치 · 서버 역할 읽기 권한이 들어온 뒤 연다' }
    if ($Options.Rollback -and $Options.ImageDigest) { throw '-Rollback 은 직전 지문을 스스로 읽는다 — -ImageDigest 와 함께 주지 않는다' }
    if (-not $Options.Rollback) { Assert-ImageDigest $Options.ImageDigest }
    $agentEntry = 'Skip'; if ($Options.AgentEntry) { $agentEntry = [string]$Options.AgentEntry }
    Assert-AgentEntryMode $agentEntry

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
    # 에이전트 입구 켜는 값 — 서버 환경 파일 스크립트가 읽는 그 값. 확인 모드와 어긋나면 바꾸기 전에 멈춘다
    $entryValue = Get-DemoConfigValue -Name 'agent-mcp-enabled' -Profile $p -Optional
    $entryState = Get-AgentEntryState $entryValue
    if ($agentEntry -ne 'Skip' -and $agentEntry -ne $entryState) {
        throw "-AgentEntry $agentEntry 인데 설정 값 config/agent-mcp-enabled 는 $(Format-AgentEntryValue $entryValue) — 입구가 $entryState 로 뜬다. 값이나 -AgentEntry 를 맞춘다"
    }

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
        Rollback = [bool]$Options.Rollback; AgentEntry = $agentEntry; EntryValue = $entryValue
    }
}

# 켜는 값 → 입구 상태. 서버 환경 파일 스크립트와 같은 규칙: 없음 · false = 꺼짐, true = 켜짐, 그 밖 낱말은 서버가 뜨지 못한다
function Get-AgentEntryState([string]$Value) {
    if ([string]::IsNullOrEmpty($Value) -or $Value -ceq 'false') { return 'Off' }
    if ($Value -ceq 'true') { return 'On' }
    throw "설정 값 config/agent-mcp-enabled 가 true · false 가 아니다 — 서버 환경 파일 스크립트가 멈춘다. 값을 고친다"
}
function Format-AgentEntryValue([string]$Value) {
    if ([string]::IsNullOrEmpty($Value)) { return '없음(꺼짐)' }
    if ($Value -ceq 'true') { return 'true(켜짐)' }
    return "$Value(꺼짐)"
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
        @('서버 스크립트', "$($script:RenderEnvPath) sha256 $($Plan.RenderEnvSha)"),
        @('에이전트 입구 설정 값', (Format-AgentEntryValue $Plan.EntryValue))
    )
    $changes = @(
        "s3://$($Plan.Bundles)/infra/render-env.sh 를 위 판으로 올림",
        "배포 문서 $($Plan.Document) 실행 → 서버 컨테이너를 새 지문으로 교체(시동 확인 실패면 서버가 직전 컨테이너로 되살림)",
        "화면: s3://$($Plan.Bundles)/web/$($Plan.Commit)/ → s3://$($Plan.WebBucket)/ 동기화(지운 파일도 지움, release.json 제외)",
        "CloudFront 무효화 /* ($($Plan.Distribution))",
        "config/previous-image ← $now · config/deployed-image ← 새 지문 (이름표 mk1:project · mk1:env · mk1:managed-by)",
        "바깥 확인: https://$($Plan.Host)/ = 200 · https://$($Plan.Host)/api/v1/me = 401",
        "발견 경로 확인: -AgentEntry $($Plan.AgentEntry)"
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

# ---- 첫 서비스 관리자 설치 ----
function Get-BootstrapPlan {
    param([hashtable]$Options)
    Assert-DemoEnvName $Options.Environment
    Assert-DemoProfile $Options.Profile
    if ($Options.ImageDigest -or $Options.Rollback -or $Options.Seed) { throw '-Bootstrap 은 지금 배포된 지문으로만 돈다 — -ImageDigest · -Rollback · -Seed 와 함께 주지 않는다' }
    $null = Read-DemoEnvFile $Options.RepoRoot $Options.Environment
    $account = Assert-DemoAccount -Profile $Options.Profile -AccountLast4 $Options.AccountLast4
    $p = $Options.Profile
    $configAccount = Get-DemoConfigValue -Name 'account-id' -Profile $p
    if ($configAccount -ne $account) { throw '설정 값 account-id 가 로그인한 계정과 다르다 — 다른 계정의 시연 자원이다. 멈춘다' }
    $repoUri = Get-DemoConfigValue -Name 'ecr-repo-uri' -Profile $p
    $bundles = Get-DemoConfigValue -Name 'bundles-bucket' -Profile $p
    $instance = Get-DemoConfigValue -Name 'server-instance-id' -Profile $p
    $document = Get-DemoConfigValue -Name 'deploy-document' -Profile $p
    $deployed = Get-DemoConfigValue -Name 'deployed-image' -Profile $p -Optional
    if ($repoUri -notmatch '/mk1-test-api$') { throw '이미지 저장소가 시연 저장소(mk1-test-api)가 아니다' }
    if ($bundles -notmatch '^mk1-test-[a-z0-9.-]+$') { throw "버킷 이름이 시연 앞머리(mk1-test-)가 아니다: $bundles" }
    if ($document -ne $script:DeployDocument) { throw "배포 문서 이름이 $($script:DeployDocument)가 아니다" }
    if ($instance -notmatch '^i-[0-9a-f]{8,17}$') { throw '서버 ID 형식이 아니다' }
    if ([string]::IsNullOrWhiteSpace($deployed) -or $deployed -eq 'none') { throw '배포된 지문(config/deployed-image)이 없다 — 첫 배포를 먼저 한다(설치는 떠 있는 서버와 같은 이미지로 돈다)' }
    Assert-ImageDigest $deployed
    # 첫 관리자 이름 · 주소 — 값은 읽지 않고(이 프로필은 읽지 못하게 막혀 있다) 이름이 있는지만 본다
    $present = @(Get-DemoParameterNames -Names $script:BootstrapNames -Profile $p)
    $missing = @($script:BootstrapNames | Where-Object { $present -notcontains $_ })
    $renderFull = Join-Path $Options.RepoRoot $script:RenderEnvPath
    Assert-CommittedFile $Options.RepoRoot $script:RenderEnvPath
    $mode = 'bootstrap'; if ($Options.Resend) { $mode = 'bootstrap-resend' }
    return [pscustomobject]@{
        Account = $account; Profile = $p; Digest = $deployed; Bundles = $bundles; Instance = $instance; Document = $document
        Mode = $mode; Present = $present; Missing = $missing
        RenderEnv = $renderFull; RenderEnvSha = (Get-FileSha256 $renderFull)
    }
}

function Show-BootstrapPlan {
    param($Plan, [bool]$Execute)
    $kind = '첫 서비스 관리자 설치'; if ($Plan.Mode -eq 'bootstrap-resend') { $kind = '첫 관리자 링크 다시 보내기' }
    $rows = @(
        @('종류', $kind),
        @('이미지 지문(지금 배포된 것)', $Plan.Digest),
        @('서버', $Plan.Instance),
        @('서버 스크립트', "$($script:RenderEnvPath) sha256 $($Plan.RenderEnvSha)")
    )
    foreach ($n in $script:BootstrapNames) {
        $state = '없음'; if ($Plan.Present -contains $n) { $state = '있음(값은 서버만 읽는다)' }
        $rows += , @("설정 값 $n", $state)
    }
    $changes = @(
        "s3://$($Plan.Bundles)/infra/render-env.sh 를 위 판으로 올림",
        "배포 문서 $($Plan.Document) 를 방식 $($Plan.Mode) 로 실행 → 서버가 위 지문의 이미지를 일회용 컨테이너(포트 없음 · 끝나면 지움)로 설치 명령 한 번"
    )
    if ($Plan.Mode -eq 'bootstrap') {
        $changes += 'DB(되돌릴 수 없음): 설치 전이면 운영 조직 · 그 소유자 계정 · 첫 서비스 관리자 계정 · 활성화 코드 · 감사 줄을 한 번에 만든다. 이미 있으면 바뀐 것 없음'
        $changes += '메일 한 통: 첫 접속 링크(받는 곳 = bootstrap/email — 메일 허용 목록이 OFF가 아니면 그 안에 있어야 한다)'
    } else {
        $changes += 'DB: 첫 관리자 대기 상태면 쓰지 않은 링크를 거두고 새 링크(감사 한 줄). 패스키 등록이 끝났으면 멈춤(바뀐 것 없음)'
        $changes += '메일 한 통: 새 첫 접속 링크(받는 곳 = bootstrap/email)'
    }
    $changes += '서버 컨테이너 · 화면 · 배포 지문은 바뀌지 않는다. 출력에는 서버의 「설치 결과」 줄만(링크 · 코드 · 주소 원문 없음)'
    Write-DemoPlan -Title '시연 첫 서비스 관리자 설치 미리보기' -Account $Plan.Account -Profile $Plan.Profile -Rows $rows -Changes $changes -Execute $Execute
}

# 서버 쪽 종료 코드 → 결과 글. 결과 줄은 서버가 가린 것(링크 · 코드 · 주소 원문 없음)만 옮긴다
function Get-BootstrapOutcome {
    param($Result)
    $lines = @(("$($Result.Output)" -split "`r?`n") | Where-Object { $_ -like '설치 결과*' })
    $code = [int]$Result.Code
    $why = "$($Result.Error)".Trim()
    if ($code -eq 0 -and $lines.Count -gt 0) {
        $kind = '이미 있음 · 바뀐 것 없음'
        if ($lines -match '만듦') { $kind = '만듦' } elseif ($lines -match '새 링크') { $kind = '링크 다시 보냄' }
        $text = "끝남 — $kind"
    } elseif ($code -eq 1 -and $lines.Count -gt 0) {
        $kind = '멈춤'; $text = '멈춤 — 바뀐 것 없음(까닭은 위 결과 줄)'
    } elseif ($code -eq 2 -and $lines.Count -gt 0) {
        $kind = '메일 실패'; $text = '메일 실패 — 계정은 만들어졌다(되돌릴 수 없음). 메일 길을 확인한 뒤 같은 명령에 -Resend 를 붙여 다시 보낸다'
    } elseif ($code -eq 3) {
        $kind = '시작하지 않음'; $text = "설치를 시작하지 않음 — 바뀐 것 없음. 서버 쪽 까닭: $why"
    } else {
        $kind = '실패'; $text = "실패 — 설치 명령이 결과 줄을 내지 못했다(종료 코드 $code, 상태 $($Result.Status)). 서버 쪽 까닭: $why"
        if ($code -eq 0) { $code = 1 }
    }
    return [pscustomobject]@{ Kind = $kind; ExitCode = $code; Lines = $lines; Text = $text }
}

function Invoke-BootstrapTest {
    param([hashtable]$Options)
    $plan = Get-BootstrapPlan $Options
    Show-BootstrapPlan $plan $Options.Execute
    if ($plan.Missing.Count -gt 0) {
        throw "첫 관리자 설정 값이 없어 멈춘다: $($plan.Missing -join ', '). 담당이 관리자 프로필로 넣는다 — powershell -NoProfile -File $($script:PutValueScript) -Env test -Profile <관리자 프로필> -AccountLast4 <끝 네 자리> -Name bootstrap-name(또는 bootstrap-email) -Execute"
    }
    if (-not $Options.Execute) { return $plan }
    $p = $plan.Profile
    Write-Host '1) 서버 스크립트 올림'
    $null = Invoke-DemoAws -Arguments @('s3', 'cp', $plan.RenderEnv, "s3://$($plan.Bundles)/infra/render-env.sh", '--only-show-errors') -Profile $p
    Write-Host '2) 설치 명령 실행'
    $cmd = Invoke-DemoAws -Arguments @('ssm', 'send-command', '--document-name', $plan.Document, '--instance-ids', $plan.Instance,
        '--parameters', "ImageDigest=$($plan.Digest),Mode=$($plan.Mode)", '--comment', "mk1 test $($plan.Mode)", '--query', 'Command.CommandId') -Profile $p
    $result = Wait-DemoCommandResult -Profile $p -Instance $plan.Instance -CommandId $cmd -TimeoutSeconds 900
    $outcome = Get-BootstrapOutcome $result
    foreach ($l in $outcome.Lines) { Write-Host "   $l" }
    Write-Host "끝: $($outcome.Text)"
    return $outcome
}

function Invoke-DeployTest {
    param([hashtable]$Options)
    if ($Options.Bootstrap) { return Invoke-BootstrapTest $Options }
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
    Write-Host '7) 발견 경로 확인'
    try {
        $discovery = Test-AgentDiscovery -PublicHost $plan.Host -Mode $plan.AgentEntry
    } catch {
        throw "$($_.Exception.Message). 배포는 끝났다(화면 200 · /api/v1/me 401). 입구를 켠 배포면 켜는 값을 false로 하고 같은 지문으로 다시 띄운다 · 앞단 경로가 없으면 앞단 묶음을 먼저"
    }
    Write-Host "   $discovery"
    Write-Host "끝: $result · 배포 지문 $($plan.Digest) · 되돌릴 곳 $($plan.Deployed)"
    return $plan
}

if ($MyInvocation.InvocationName -ne '.') {
    $r = Invoke-DeployTest @{
        RepoRoot = $repoRoot; Environment = $Environment; Profile = $Profile; AccountLast4 = $AccountLast4
        ImageDigest = $ImageDigest; Rollback = [bool]$Rollback; Bootstrap = [bool]$Bootstrap; Resend = [bool]$Resend; Seed = [bool]$Seed
        Round = $Round; AgentEntry = $AgentEntry; Execute = [bool]$Execute
    }
    # 설치는 서버의 종료 코드를 그대로 돌려준다(0 끝남 · 1 멈춤 · 2 메일 실패 · 3 시작하지 않음)
    if ($r -and $r.PSObject.Properties['ExitCode']) { exit $r.ExitCode }
}
