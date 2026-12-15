# 로컬 시연 전용. 실행 결과와 DB 사본은 저장소 밖 작업 자리에 둔다.
# 작업 자리: -WorkRoot → 환경 변수 MLAA_WORK_ROOT → 시스템 임시 폴더(그 아래 mlaa-work). 자리를 따로 준 때만 임시 폴더 · Gradle 홈도 그 아래로 옮긴다.
[CmdletBinding()]
param(
    [ValidateSet('db', 'api', 'web', 'up', 'down', 'open-signup', 'bootstrap', 'snapshot', 'restore', 'reset', 'run-api', 'run-web')]
    [string]$Action = 'up',
    [string]$Jar,
    [string]$AdminName = '운영 담당',
    [string]$AdminEmail = 'ops@mlaa.test',
    [switch]$Resend,
    [ValidateRange(1024, 65535)][int]$DbPort = 5432,
    [ValidateRange(1024, 65535)][int]$ApiPort = 8080,
    [ValidateRange(1024, 65535)][int]$WebPort = 5173,
    [string]$WorkRoot,
    [switch]$ConfirmReset,
    [switch]$ConfirmRestore
)
$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path $PSScriptRoot -Parent
. (Join-Path $repoRoot 'infra/scripts/lib/demo-common.ps1')
$workRoot = Resolve-DemoWorkRoot $WorkRoot ''
if ($WorkRoot -or $env:MLAA_WORK_ROOT) {
    $env:TEMP = Resolve-DemoWorkRoot $workRoot 'tmp'
    $env:TMP = $env:TEMP
    if (-not $env:GRADLE_USER_HOME) { $env:GRADLE_USER_HOME = Join-Path $workRoot 'gradle-home' }
}
$hash = [Security.Cryptography.SHA256]::Create()
$key = ([BitConverter]::ToString($hash.ComputeHash([Text.Encoding]::UTF8.GetBytes($repoRoot.ToLowerInvariant())))).Replace('-', '').Substring(0, 12).ToLowerInvariant()
$runtimeRoot = Join-Path $workRoot "tmp/local-demo/$key"
$container = "mlaa-local-demo-$key"
$volume = "$container-data"
$ownerLabel = "mlaa.local-demo=$key"
New-Item -ItemType Directory -Path $runtimeRoot -Force | Out-Null
$statePath = Join-Path $runtimeRoot 'processes.json'
$snapshotPath = Join-Path $runtimeRoot 'snapshot.dump'

function Invoke-Docker {
    param([string[]]$Arguments)
    & docker @Arguments
    if ($LASTEXITCODE -ne 0) { throw 'Docker 명령 실패. 이 명령이 관리하는 자원만 확인하세요.' }
}
function Assert-FreePort([int]$Port) {
    $listener = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, $Port)
    try { $listener.Start() } catch { throw "포트 $Port 사용 중. 기존 프로세스를 내리지 말고 -DbPort/-ApiPort/-WebPort로 빈 포트를 지정하세요." }
    finally { $listener.Stop() }
}
function Get-OwnerLabel([string[]]$Arguments) {
    # 이름표를 JSON으로 받아 읽는다 — Windows PowerShell 5.1은 바깥 명령에 넘기는 인자 안의 큰따옴표를 지우므로 형식 문자열에 큰따옴표를 쓰지 않는다.
    $text = & docker @Arguments
    if ($LASTEXITCODE -ne 0 -or -not $text) { return $null }
    $labels = ($text -join '') | ConvertFrom-Json
    if ($null -eq $labels) { return $null }
    return $labels.'mlaa.local-demo'
}
function Get-Container {
    $found = & docker ps -a --filter "name=^/$container`$" --format '{{.Names}}'
    if ($LASTEXITCODE -ne 0) { throw 'Docker를 사용할 수 없습니다.' }
    if ($found -eq $container) {
        $label = Get-OwnerLabel @('inspect', '--format', '{{json .Config.Labels}}', $container)
        if ($LASTEXITCODE -ne 0 -or $label -ne $key) { throw '같은 이름의 다른 컨테이너입니다. 중지합니다.' }
        return $true
    }
    return $false
}
function Assert-OwnedDb {
    if (-not (Get-Container)) { throw '이 작업 폴더의 DB를 먼저 띄우세요.' }
    $mapped = & docker port $container 5432/tcp
    if ($LASTEXITCODE -ne 0 -or $mapped -ne "127.0.0.1:$DbPort") { throw 'DB 포트가 요청과 다릅니다. 처음 지정한 -DbPort를 사용하세요.' }
    $running = & docker inspect --format '{{.State.Running}}' $container
    if ($LASTEXITCODE -ne 0 -or $running -ne 'true') { throw '이 작업 폴더의 DB가 실행 중이 아닙니다.' }
}
function Read-State {
    if (Test-Path -LiteralPath $statePath) { return Get-Content -LiteralPath $statePath -Raw | ConvertFrom-Json }
    return [pscustomobject]@{ DbPort = $DbPort; ApiPort = $ApiPort; WebPort = $WebPort; Api = $null; Web = $null }
}
function Save-State($State) { $State | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $statePath -Encoding UTF8 }
function Get-OwnedProcess($Entry) {
    if ($null -eq $Entry) { return $null }
    $proc = Get-Process -Id $Entry.Id -ErrorAction SilentlyContinue
    if ($proc -and $proc.StartTime.ToUniversalTime().Ticks.ToString() -eq $Entry.StartTicks) { return $proc }
    return $null
}
function Stop-OwnedTree($Entry) {
    $proc = Get-OwnedProcess $Entry
    if (-not $proc) { return }
    # 부모의 시작 시각도 대조해 PID가 재사용된 다른 프로세스는 건드리지 않는다.
    $children = @(Get-CimInstance Win32_Process -Filter "ParentProcessId = $($proc.Id)")
    foreach ($child in $children) {
        $childProc = Get-Process -Id $child.ProcessId -ErrorAction SilentlyContinue
        if ($childProc -and $childProc.StartTime -ge $proc.StartTime) {
            Stop-OwnedTree ([pscustomobject]@{ Id = $childProc.Id; StartTicks = $childProc.StartTime.ToUniversalTime().Ticks.ToString() })
        }
    }
    if (Get-OwnedProcess $Entry) { Stop-Process -Id $proc.Id -ErrorAction Stop }
}
function Wait-Url([string]$Url) {
    for ($attempt = 0; $attempt -lt 90; $attempt++) {
        try { $response = Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec 2; if ($response.StatusCode -eq 200) { return } } catch { }
        Start-Sleep -Seconds 1
    }
    throw "기동 확인 시간 초과: $Url. 로그는 $runtimeRoot 에 있습니다(인증번호가 있을 수 있어 공유하지 마세요)."
}
function Start-Db {
    if (-not (Get-Container)) {
        Assert-FreePort $DbPort
        # 개발용 가짜 값이다. 운영 비밀·사용자 환경 파일은 읽지 않는다.
        $existingVolume = & docker volume ls --filter "name=^$volume`$" --format '{{.Name}}'
        if ($LASTEXITCODE -ne 0) { throw '볼륨 목록 확인 실패' }
        if ($existingVolume -eq $volume) {
            $label = Get-OwnerLabel @('volume', 'inspect', '--format', '{{json .Labels}}', $volume)
            if ($LASTEXITCODE -ne 0 -or $label -ne $key) { throw '같은 이름의 다른 볼륨입니다.' }
        } else { Invoke-Docker -Arguments @('volume', 'create', '--label', $ownerLabel, $volume) | Out-Null }
        Invoke-Docker -Arguments @('run', '-d', '--pull=never', '--name', $container, '--label', $ownerLabel,
            '-p', "127.0.0.1:${DbPort}:5432", '-e', 'POSTGRES_DB=mlaa', '-e', 'POSTGRES_USER=postgres',
            '-e', 'POSTGRES_PASSWORD=local-demo-fake', '--mount', "type=volume,source=$volume,target=/var/lib/postgresql",
            '--mount', "type=bind,source=$repoRoot/apps/api/src/test/resources/db/bootstrap/roles.sql,target=/docker-entrypoint-initdb.d/01-roles.sql,readonly",
            '--mount', "type=bind,source=$repoRoot/infra/local/02-logins.sql,target=/docker-entrypoint-initdb.d/02-logins.sql,readonly", 'postgres:18.6') | Out-Null
    } else {
        $mapped = & docker port $container 5432/tcp
        if ($LASTEXITCODE -ne 0 -or $mapped -ne "127.0.0.1:$DbPort") { throw '기존 DB 포트와 요청이 다릅니다. 처음 사용한 -DbPort를 지정하세요.' }
        $running = & docker inspect --format '{{.State.Running}}' $container
        if ($running -ne 'true') { Assert-FreePort $DbPort; Invoke-Docker -Arguments @('start', $container) | Out-Null }
    }
    for ($attempt = 0; $attempt -lt 60; $attempt++) {
        & docker exec $container pg_isready -U postgres -d mlaa *> $null
        if ($LASTEXITCODE -eq 0) { Write-Host "DB 준비: localhost:$DbPort"; return }
        Start-Sleep -Seconds 1
    }
    throw 'DB 준비 시간 초과'
}
function Start-App([string]$Kind) {
    $state = Read-State
    if (Get-OwnedProcess $state.$Kind) {
        if ($state.DbPort -ne $DbPort -or $state.ApiPort -ne $ApiPort -or $state.WebPort -ne $WebPort) { throw '실행 중인 포트와 요청이 다릅니다.' }
        Write-Host "$Kind 이미 실행 중"; return
    }
    if ($Kind -eq 'Api') {
        Assert-OwnedDb
        Assert-FreePort $ApiPort
        if (-not $Jar -or -not (Test-Path -LiteralPath $Jar -PathType Leaf)) { throw '미리 빌드한 실행 jar를 -Jar로 지정하세요. 이 명령은 빌드하지 않습니다.' }
        $script:Jar = (Resolve-Path -LiteralPath $Jar).Path
    } else {
        if (-not (Get-OwnedProcess $state.Api)) { throw '이 작업 폴더의 서버를 먼저 띄우세요.' }
        Assert-FreePort $WebPort
    }
    foreach ($activeKind in @('Api', 'Web')) {
        if ((Get-OwnedProcess $state.$activeKind) -and ($state.DbPort -ne $DbPort -or $state.ApiPort -ne $ApiPort -or $state.WebPort -ne $WebPort)) { throw '먼저 실행한 명령과 같은 포트를 지정하세요.' }
    }
    $state.DbPort = $DbPort; $state.ApiPort = $ApiPort; $state.WebPort = $WebPort
    $shellPath = (Get-Process -Id $PID).Path
    $argsText = "-NoProfile -File `"$PSCommandPath`" -Action run-$($Kind.ToLowerInvariant()) -DbPort $DbPort -ApiPort $ApiPort -WebPort $WebPort"
    if ($Kind -eq 'Api') { $argsText += " -Jar `"$Jar`"" }
    $proc = Start-Process -FilePath $shellPath -ArgumentList $argsText -WindowStyle Hidden -WorkingDirectory $repoRoot -PassThru -RedirectStandardOutput "$runtimeRoot/$Kind.log" -RedirectStandardError "$runtimeRoot/$Kind.err.log"
    $state.$Kind = [pscustomobject]@{ Id = $proc.Id; StartTicks = $proc.StartTime.ToUniversalTime().Ticks.ToString() }
    Save-State $state
    try {
        if ($Kind -eq 'Api') { Wait-Url "http://localhost:$ApiPort/actuator/health" } else { Wait-Url "http://localhost:$WebPort/" }
        if (-not (Get-OwnedProcess $state.$Kind)) { throw "$Kind 프로세스가 종료됐습니다." }
    } catch { Stop-OwnedTree $state.$Kind; $state.$Kind = $null; Save-State $state; throw }
    Write-Host "$Kind 준비"
}
function Stop-Apps {
    $state = Read-State
    Stop-OwnedTree $state.Web; Stop-OwnedTree $state.Api
    $state.Web = $null; $state.Api = $null; Save-State $state
}

switch ($Action) {
    'run-api' {
        $env:MK1_ENV = 'local'; $env:SPRING_PROFILES_ACTIVE = 'local'
        $env:SPRING_DATASOURCE_URL = "jdbc:postgresql://localhost:$DbPort/mlaa"
        $env:SPRING_DATASOURCE_USERNAME = 'mlaa_app'; $env:SPRING_DATASOURCE_PASSWORD = 'local-demo-fake'
        $env:SPRING_FLYWAY_USER = 'mlaa_migrator'; $env:SPRING_FLYWAY_PASSWORD = 'local-demo-fake'
        $env:MLAA_PUBLIC_BASE_URL = "http://localhost:$WebPort"; $env:MLAA_HTTP_ALLOWED_HOSTS = 'localhost'
        & java -jar $Jar "--server.port=$ApiPort" '--mlaa.seed.dataset=demo-org-1'
        exit $LASTEXITCODE
    }
    'run-web' {
        $env:MLAA_DEV_API_PROXY = "http://localhost:$ApiPort"; $env:MLAA_DEV_STUB = '0'
        & pnpm --dir "$repoRoot/apps/web" run dev --host localhost --port $WebPort --strictPort
        exit $LASTEXITCODE
    }
    'db' { Start-Db }
    'api' { Start-App 'Api' }
    'web' { Start-App 'Web' }
    'up' {
        # 시작 전에 필수 파일·포트부터 확인한다. 이미 관리 중인 프로세스는 그대로 둔다.
        if (-not $Jar -or -not (Test-Path -LiteralPath $Jar -PathType Leaf)) { throw '-Jar에 미리 빌드한 실행 jar를 지정하세요.' }
        $state = Read-State
        if (-not (Get-OwnedProcess $state.Api)) { Assert-FreePort $ApiPort }
        if (-not (Get-OwnedProcess $state.Web)) { Assert-FreePort $WebPort }
        Start-Db; Start-App 'Api'; Start-App 'Web'
        Write-Host "화면: http://localhost:$WebPort/ (패스키 등록 출처와 포트를 같게 유지하세요)"
    }
    'down' { Stop-Apps; if (Get-Container) { Invoke-Docker -Arguments @('stop', $container) | Out-Null }; Write-Host '중지 완료. DB 볼륨은 보존합니다.' }
    'open-signup' {
        # 로컬 전용 — 제품 기본값(가입 문 닫힘)을 로컬 DB에서만 연다. 서버가 변경 파일과 환경 표지를 넣은 뒤(api 다음)에 돌린다.
        Assert-OwnedDb
        Invoke-Docker -Arguments @('cp', "$repoRoot/infra/local/open-signup.sql", "${container}:/tmp/open-signup.sql")
        try { Invoke-Docker -Arguments @('exec', $container, 'psql', '-U', 'postgres', '-d', 'mlaa', '-v', 'ON_ERROR_STOP=1', '-q', '-f', '/tmp/open-signup.sql') }
        finally { & docker exec $container rm -f /tmp/open-signup.sql *> $null }
        Write-Host '가입 문 열림(로컬 DB). 화면에서 가입할 수 있습니다.'
    }
    'bootstrap' {
        # 첫 서비스 관리자 설치 — 같은 실행 jar를 명령 모드로 한 번 돌린다(웹을 띄우지 않음). 서버가 변경 파일과 환경 표지를 넣은 뒤(api 다음)에 돌린다.
        # 이름 · 주소는 환경변수로 넘긴다(명령 줄에 남지 않게). 출력은 로그 파일에 두고 결과 줄만 화면에 보인다 — 첫 접속 링크는 로그 파일의 「메일(보내지 않음)」 줄에 있다.
        Assert-OwnedDb
        if (-not $Jar -or -not (Test-Path -LiteralPath $Jar -PathType Leaf)) { throw '미리 빌드한 실행 jar를 -Jar로 지정하세요. 이 명령은 빌드하지 않습니다.' }
        $jarPath = (Resolve-Path -LiteralPath $Jar).Path
        $log = Join-Path $runtimeRoot 'Bootstrap.log'
        $env:MK1_ENV = 'local'; $env:SPRING_PROFILES_ACTIVE = 'local'
        $env:SPRING_DATASOURCE_URL = "jdbc:postgresql://localhost:$DbPort/mlaa"
        $env:SPRING_DATASOURCE_USERNAME = 'mlaa_app'; $env:SPRING_DATASOURCE_PASSWORD = 'local-demo-fake'
        $env:SPRING_FLYWAY_USER = 'mlaa_migrator'; $env:SPRING_FLYWAY_PASSWORD = 'local-demo-fake'
        $env:MLAA_PUBLIC_BASE_URL = "http://localhost:$WebPort"; $env:MLAA_HTTP_ALLOWED_HOSTS = 'localhost'
        $env:MLAA_BOOTSTRAP_RUN = 'first-admin'; $env:MLAA_BOOTSTRAP_ADMIN_NAME = $AdminName; $env:MLAA_BOOTSTRAP_ADMIN_EMAIL = $AdminEmail
        $env:MLAA_BOOTSTRAP_RESEND = if ($Resend) { 'true' } else { 'false' }
        # cmd의 넘김(>)은 바이트를 그대로 둔다 — 서버 출력(UTF-8)이 깨지지 않게
        & cmd.exe /d /c "java -jar `"$jarPath`" > `"$log`" 2>&1"
        $code = $LASTEXITCODE
        $lines = @(Get-Content -LiteralPath $log -Encoding UTF8 | Where-Object { $_ -like '설치 결과*' })
        if ($lines.Count -eq 0) { Write-Host "설치 결과 줄이 없습니다(종료 코드 $code). 로그: $log" } else { $lines | ForEach-Object { Write-Host $_ } }
        Write-Host "첫 접속 링크: $log 의 「메일(보내지 않음)」 줄(공유 · 커밋하지 않음). 화면: http://localhost:$WebPort/ (web 먼저)"
        exit $code
    }
    'snapshot' {
        Assert-OwnedDb
        Stop-Apps
        Invoke-Docker -Arguments @('exec', $container, 'pg_dump', '-U', 'postgres', '-d', 'mlaa', '-Fc', '-f', '/tmp/local-demo.dump')
        Invoke-Docker -Arguments @('cp', "${container}:/tmp/local-demo.dump", "$snapshotPath.pending")
        Move-Item -LiteralPath "$snapshotPath.pending" -Destination $snapshotPath -Force
        Invoke-Docker -Arguments @('exec', $container, 'rm', '-f', '/tmp/local-demo.dump')
        Write-Host "DB 사본 보관: $snapshotPath. 서버·화면을 다시 띄우세요."
    }
    'restore' {
        if (-not $ConfirmRestore) { throw '현재 로컬 DB를 덮어씁니다. -ConfirmRestore를 지정하세요.' }
        if (-not (Test-Path -LiteralPath $snapshotPath)) { throw '보관한 DB 사본이 없습니다.' }
        Assert-OwnedDb
        Stop-Apps
        Invoke-Docker -Arguments @('cp', $snapshotPath, "${container}:/tmp/local-demo.dump")
        Invoke-Docker -Arguments @('exec', $container, 'pg_restore', '-U', 'postgres', '-d', 'mlaa', '--clean', '--if-exists', '--exit-on-error', '--single-transaction', '/tmp/local-demo.dump')
        Invoke-Docker -Arguments @('exec', $container, 'rm', '-f', '/tmp/local-demo.dump')
        Write-Host '복원 완료. 씨앗을 다시 넣지 않았습니다. 서버·화면을 다시 띄우세요.'
    }
    'reset' {
        if (-not $ConfirmReset) { throw '로컬 DB와 패스키 등록을 지웁니다. -ConfirmReset을 지정하세요. DB 사본은 남습니다.' }
        $exists = Get-Container
        $label = Get-OwnerLabel @('volume', 'inspect', '--format', '{{json .Labels}}', $volume)
        if ($LASTEXITCODE -ne 0 -or $label -ne $key) { throw '관리하는 볼륨임을 확인하지 못해 지우지 않습니다.' }
        Stop-Apps
        if ($exists) { Invoke-Docker -Arguments @('rm', '-f', $container) | Out-Null }
        Invoke-Docker -Arguments @('volume', 'rm', $volume) | Out-Null
        Write-Host '로컬 DB 초기화 완료. db → api → web 순서로 다시 띄우고 패스키를 다시 등록하세요.'
    }
}
