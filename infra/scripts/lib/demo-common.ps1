# 시연(test) 배포 스크립트 셋이 함께 쓰는 검사 · 미리보기 · AWS 호출 도구.
# 규칙: 시연(test)이 아니면 멈춘다 · 운영(prod) 값이 보이면 멈춘다 · 계정 번호는 끝 네 자리만 보인다 · 비밀값은 출력하지 않는다.
# Windows PowerShell 5.1과 PowerShell 7 모두에서 돈다(삼항 · ?? 연산자를 쓰지 않는다).

$script:DemoRegion = 'ap-northeast-2'
$script:DemoEnv = 'test'

function Assert-DemoEnvName([string]$Environment) {
    if ($Environment -ne $script:DemoEnv) { throw "시연(test) 전용 스크립트다. 받은 환경: '$Environment' — 멈춘다" }
}

function Assert-NoProdValue([string]$Label, [string]$Value) {
    if ([string]::IsNullOrEmpty($Value)) { return }
    if ($Value -match '(^|[^a-z])prod([^a-z]|$)' -or $Value -match '/mlaa/prod' -or $Value -match 'mk1-prod-') {
        throw "$Label 에 운영(prod) 값이 보인다 — 멈춘다"
    }
}

function Read-DemoEnvFile([string]$RepoRoot, [string]$Environment) {
    Assert-DemoEnvName $Environment
    $path = Join-Path $RepoRoot "infra/config/env.$Environment.json"
    if (-not (Test-Path -LiteralPath $path)) { throw "환경 파일이 없다: infra/config/env.$Environment.json" }
    $cfg = Get-Content -LiteralPath $path -Raw -Encoding UTF8 | ConvertFrom-Json
    $errors = @()
    if ($cfg.'mk1:env' -ne $script:DemoEnv) { $errors += "mk1:env가 test가 아니다($($cfg.'mk1:env'))" }
    if ($cfg.'mk1:region' -ne $script:DemoRegion) { $errors += "mk1:region이 $($script:DemoRegion)가 아니다" }
    if ($cfg.'mk1:ssmPrefix' -ne '/mlaa/test') { $errors += 'mk1:ssmPrefix가 /mlaa/test가 아니다' }
    if (-not $cfg.'mk1:host') { $errors += 'mk1:host가 비어 있다' }
    if (-not $cfg.'mk1:expires') { $errors += 'mk1:expires(만료)가 비어 있다 — 시연 자원은 만료 이름표가 있어야 한다' }
    foreach ($p in $cfg.PSObject.Properties) {
        if ($p.Name.StartsWith('_')) { continue }  # 설명 칸
        try { Assert-NoProdValue $p.Name ([string]$p.Value) } catch { $errors += $_.Exception.Message }
    }
    if ($errors.Count -gt 0) { throw "환경 파일 검사 실패 $($errors.Count)건: $($errors -join ' / ')" }
    return $cfg
}

function Assert-DemoProfile([string]$Profile) {
    if ([string]::IsNullOrWhiteSpace($Profile)) { throw '-Profile 이 비어 있다 — 기본 프로필로 실행하지 않는다' }
    Assert-NoProdValue '-Profile' $Profile
}

function Format-AccountTail([string]$Account) {
    if ($Account -notmatch '^\d{12}$') { throw '계정 번호 형식이 아니다(12자리)' }
    return '********' + $Account.Substring(8)
}

# AWS 명령줄 호출. 시험은 이 함수 대신 같은 이름의 가짜 함수 aws 를 둔다.
# 반환: 표준 출력 글(앞뒤 공백 제거). 실패하면 멈춘다 — 출력에 비밀이 섞일 수 있는 호출은 -Quiet 로 오류 글을 감춘다.
function Invoke-DemoAws {
    param([string[]]$Arguments, [string]$Profile, [switch]$Quiet, [switch]$AllowNotFound)
    $all = @($Arguments) + @('--region', $script:DemoRegion, '--profile', $Profile, '--output', 'text')
    $errFile = [IO.Path]::GetTempFileName()
    try {
        # Windows PowerShell 5.1은 멈춤 설정 아래에서 바깥 명령의 오류 글을 파일로 돌리면 그 글 한 줄만으로 멈춘다
        # (종료 코드를 보기도 전에). 이 호출 동안만 멈춤 설정을 풀고, 성공 · 실패는 종료 코드로 가른다.
        $prevPreference = $ErrorActionPreference
        $ErrorActionPreference = 'Continue'
        try {
            $out = & aws @all 2> $errFile
            $code = $LASTEXITCODE
        } finally { $ErrorActionPreference = $prevPreference }
        if ($code -ne 0) {
            $err = Get-Content -LiteralPath $errFile -Raw -ErrorAction SilentlyContinue
            if ($AllowNotFound -and $err -match 'ParameterNotFound|NotFound|404|does not exist') { return $null }
            if ($Quiet) { throw "AWS 호출 실패($($Arguments[0]) $($Arguments[1])) — 오류 글은 감춤" }
            throw "AWS 호출 실패($($Arguments[0]) $($Arguments[1])): $err"
        }
        if ($null -eq $out) { return '' }
        return ((@($out) -join "`n").Trim())
    } finally { Remove-Item -LiteralPath $errFile -Force -ErrorAction SilentlyContinue }
}

# 신원 조회 → 계정 번호 끝 네 자리가 담당이 준 값과 같아야 한다. 같지 않으면 멈춘다.
function Assert-DemoAccount {
    param([string]$Profile, [string]$AccountLast4)
    if ($AccountLast4 -notmatch '^\d{4}$') { throw '-AccountLast4 는 계정 번호 끝 네 자리 숫자다' }
    $account = Invoke-DemoAws -Arguments @('sts', 'get-caller-identity', '--query', 'Account') -Profile $Profile
    if ($account -notmatch '^\d{12}$') { throw '신원 조회 결과가 계정 번호가 아니다 — 로그인(aws login)을 확인한다' }
    if ($account.Substring(8) -ne $AccountLast4) { throw "로그인한 계정($(Format-AccountTail $account))이 -AccountLast4 와 다르다 — 멈춘다" }
    return $account
}

function Get-DemoConfigValue {
    param([string]$Name, [string]$Profile, [switch]$Optional)
    if ($Name -notmatch '^[a-z0-9-]+$') { throw "설정 이름 형식이 아니다: $Name" }
    $v = Invoke-DemoAws -Arguments @('ssm', 'get-parameter', '--name', "/mlaa/test/config/$Name", '--query', 'Parameter.Value') -Profile $Profile -AllowNotFound:$Optional
    if (-not $Optional -and [string]::IsNullOrWhiteSpace($v)) { throw "설정 값이 없다: /mlaa/test/config/$Name — 인프라 올리기(config 스택)를 먼저" }
    if ($null -ne $v) { Assert-NoProdValue "config/$Name" $v }
    return $v
}

# 미리보기 한 장. 실행 스위치가 없으면 이것만 보이고 끝난다.
function Write-DemoPlan {
    param([string]$Title, [string]$Account, [string]$Profile, [object[]]$Rows, [string[]]$Changes, [bool]$Execute)
    Write-Host "== $Title =="
    Write-Host ("대상 계정: {0} · 리전: {1} · 프로필: {2} · 환경: test" -f (Format-AccountTail $Account), $script:DemoRegion, $Profile)
    foreach ($r in $Rows) { Write-Host ("- {0}: {1}" -f $r[0], $r[1]) }
    Write-Host '바뀔 것:'
    $i = 1
    foreach ($c in $Changes) { Write-Host ("  {0}. {1}" -f $i, $c); $i++ }
    if (-not $Execute) { Write-Host '미리보기만 했다 — 아무것도 바꾸지 않았다. 실행하려면 같은 명령에 -Execute 를 붙인다.' }
}

function Assert-ImageDigest([string]$Digest) {
    if ($Digest -notmatch '^sha256:[a-f0-9]{64}$') { throw '이미지 지문은 sha256:<64자리 소문자 16진수> 꼴이어야 한다' }
}

function Get-FileSha256([string]$Path) {
    return (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLowerInvariant()
}

# SSM 명령이 끝나기를 기다려 상태 · 종료 코드 · 출력을 돌려준다(실패해도 멈추지 않는다 — 종료 코드로 가르는 단계가 쓴다).
# 출력은 서버 스크립트가 고른 글뿐이다(값 · 링크 · 코드 없음).
function Wait-DemoCommandResult {
    param([string]$Profile, [string]$Instance, [string]$CommandId, [int]$TimeoutSeconds = 600, [int]$PollSeconds = 5)
    $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
    $base = @('ssm', 'get-command-invocation', '--command-id', $CommandId, '--instance-id', $Instance, '--query')
    while ((Get-Date) -lt $deadline) {
        Start-Sleep -Seconds $PollSeconds
        $status = Invoke-DemoAws -Arguments ($base + @('Status')) -Profile $Profile -AllowNotFound
        if ($status -in @('Success', 'Failed', 'Cancelled', 'TimedOut', 'Cancelling')) {
            $code = Invoke-DemoAws -Arguments ($base + @('ResponseCode')) -Profile $Profile
            $parsed = 0
            if (-not [int]::TryParse("$code", [ref]$parsed)) { $parsed = -1 }
            return [pscustomobject]@{
                Status = $status; Code = $parsed
                Output = (Invoke-DemoAws -Arguments ($base + @('StandardOutputContent')) -Profile $Profile)
                Error = (Invoke-DemoAws -Arguments ($base + @('StandardErrorContent')) -Profile $Profile)
            }
        }
    }
    throw "서버 명령이 $TimeoutSeconds 초 안에 끝나지 않았다(명령 $CommandId)"
}

# SSM 명령이 끝나기를 기다린다. 실패하면 서버 쪽 오류 글(비밀 없음 — 서버 스크립트가 값을 출력하지 않음)을 붙여 멈춘다.
function Wait-DemoCommand {
    param([string]$Profile, [string]$Instance, [string]$CommandId, [int]$TimeoutSeconds = 600, [int]$PollSeconds = 5)
    $r = Wait-DemoCommandResult -Profile $Profile -Instance $Instance -CommandId $CommandId -TimeoutSeconds $TimeoutSeconds -PollSeconds $PollSeconds
    if ($r.Status -ne 'Success') { throw "서버 명령 실패($($r.Status)). 서버 쪽 마지막 글: $($r.Error)" }
}

# 설정 값이 있는지 이름만 본다(값을 읽지 않는다 — 좁은 역할이 읽지 못하는 개인 값에도 쓴다). 돌려줌: 있는 전체 이름 목록
function Get-DemoParameterNames {
    param([string[]]$Names, [string]$Profile)
    foreach ($n in $Names) { if ($n -notmatch '^/mlaa/test/[a-z0-9/-]+$') { throw "설정 이름 형식이 아니다: $n" } }
    $text = Invoke-DemoAws -Arguments @('ssm', 'describe-parameters', '--parameter-filters', ("Key=Name,Option=Equals,Values=" + ($Names -join ',')), '--query', 'Parameters[].Name') -Profile $Profile
    return @(($text -split '\s+') | Where-Object { $Names -contains $_ })
}

# 바깥 도구를 못 찾았을 때 흔한 설치 위치를 찾아보고 알린다 — 설치 직후 이 터미널의 PATH가 옛것이라 못 찾는 일이 잦다
function Find-DemoTool {
    param([string]$Command, [string]$Label, [string[]]$Candidates)
    $found = Get-Command $Command -ErrorAction SilentlyContinue
    if ($found) { return $found.Source }
    foreach ($c in $Candidates) {
        if (-not $c) { continue }
        # 판 번호가 든 폴더(PostgreSQL\17 등)는 별표로 찾는다 — 가장 높은 판을 고른다
        $hit = Get-ChildItem -Path $c -ErrorAction SilentlyContinue | Sort-Object FullName -Descending | Select-Object -First 1
        if ($hit) {
            $dir = Split-Path $hit.FullName -Parent
            throw "$Label($Command)을 PATH에서 찾지 못했지만 설치는 되어 있다: $($hit.FullName)`n이 터미널을 닫고 다시 열거나, 이 터미널에서 이 한 줄을 실행한 뒤 다시 돌린다:`n`$env:Path += ';$dir'"
        }
    }
    throw "$Label($Command)이 없다 — 설치한 뒤 터미널을 다시 열고 다시 돌린다"
}

# 서버에 올리는 스크립트는 커밋된 내용과 같아야 한다(작업 트리에서 손댄 판을 서버에 보내지 않는다).
function Assert-CommittedFile([string]$RepoRoot, [string]$RelPath) {
    # git의 경고 글(줄 끝 변환 등)이 5.1에서 오류로 바뀌지 않게 이 동안만 Continue
    $prev = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
    try {
        $null = & git -C $RepoRoot diff --quiet HEAD -- $RelPath 2> $null
        $code = $LASTEXITCODE
        $tracked = & git -C $RepoRoot ls-files -- $RelPath 2> $null
    } finally { $ErrorActionPreference = $prev }
    if ($code -ne 0) { throw "$RelPath 가 커밋된 내용과 다르다 — 커밋한 판만 서버에 보낸다" }
    if ($RelPath -like '*.sh' -and ([IO.File]::ReadAllBytes((Join-Path $RepoRoot $RelPath)) -contains 13)) {
        throw "$RelPath 의 줄 끝이 CRLF다 — 서버의 bash가 읽지 못한다(LF로 다시 받는다)"
    }
    if (-not $tracked) { throw "$RelPath 가 저장소에 없다" }
}

# 작업 자리(임시 파일 · 로그) — 드라이브를 박아 두지 않는다. 고르는 차례: 인자 → 환경 변수 MLAA_WORK_ROOT → 시스템 임시 폴더.
# 만들어 보고 쓸 수 없으면 여기서 멈춘다 — 바깥 연결(포트 포워딩 등)을 열기 전에 부른다.
function Resolve-DemoWorkRoot {
    param([string]$WorkRoot, [string]$Leaf)
    $base = if ($WorkRoot) { $WorkRoot } elseif ($env:MLAA_WORK_ROOT) { $env:MLAA_WORK_ROOT } else { Join-Path ([IO.Path]::GetTempPath()) 'mlaa-work' }
    $path = if ($Leaf) { Join-Path $base $Leaf } else { $base }
    try {
        New-Item -ItemType Directory -Force -Path $path -ErrorAction Stop | Out-Null
        $probe = Join-Path $path ('.probe-' + [Guid]::NewGuid().ToString('N'))
        [IO.File]::WriteAllText($probe, 'x')
        Remove-Item -LiteralPath $probe -Force
    } catch {
        throw "작업 자리를 쓸 수 없다($path) — 쓸 수 있는 폴더를 -WorkRoot 인자나 환경 변수 MLAA_WORK_ROOT 로 준다"
    }
    return $path
}
