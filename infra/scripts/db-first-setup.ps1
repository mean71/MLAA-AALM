# 시연(test) DB 첫 준비 — 담당 PC에서 담당이 관리자 프로필로 실행한다(관리자 · 앱용 · 변경 파일용 비밀번호를 SSM에서 읽기 때문).
# 길: 담당 PC → SSM 포트 포워딩(서버 경유) → DB. 비밀번호는 이 프로세스의 환경변수로만 잠깐 있고 인자 · 출력 · 파일에 남지 않는다.
# 단계(기본 all = 차례대로 셋, 다시 실행해도 같은 결과):
#   roles   — 역할 셋(없을 때만) · 앱용(mlaa_app) · 변경 파일용(mlaa_migrator) 로그인 켜기와 비밀번호 · DB 만들기 권한 [관리자로]
#   migrate — 서버 jar 안의 변경 파일을 변경 파일용 로그인으로 적용(이미 적용한 것은 건너뜀) [mlaa_migrator로]
#   marker  — DB 환경 표지 한 줄(환경 이름 · 계정 ID, 없을 때만)을 넣고 대조 [표 주인 mlaa_migrator로]
# 교체 배포에 새 변경 파일이 있으면 배포 전에 -Stage migrate 만 다시 돌린다.
# 기본은 미리보기(AWS 읽기만, DB 접속 없음). -Execute 를 붙여야 바꾼다.
# 필요: AWS 명령줄 v2 · 세션 관리 플러그인 · psql 15 이상 · Java 21 · 게시한 지문과 같은 커밋으로 빌드한 서버 jar
# 작업 자리(jar 풀기 · 포트 포워딩 로그): -WorkRoot → 환경 변수 MLAA_WORK_ROOT → 시스템 임시 폴더. 쓸 수 없으면 포트 포워딩을 열기 전에 멈춘다.
# 예) powershell -NoProfile -File infra/scripts/db-first-setup.ps1 -Env test -Profile <관리자 프로필> -AccountLast4 1234 -Jar <서버 jar>
[CmdletBinding()]
param(
    [Alias('Env')][string]$Environment,
    [string]$Profile,
    [string]$AccountLast4,
    [string]$Jar,
    [ValidateSet('all', 'roles', 'migrate', 'marker')][string]$Stage = 'all',
    [string]$JavaHome,
    [ValidateRange(1024, 65535)][int]$LocalPort = 15432,
    [string]$WorkRoot,
    [switch]$Execute
)
$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
. (Join-Path $PSScriptRoot 'lib/demo-common.ps1')

$script:RolesSql = 'apps/api/src/test/resources/db/bootstrap/roles.sql'
$script:WorkRoot = $null   # 실행 때 Resolve-DemoWorkRoot 가 정한다(드라이브를 박아 두지 않는다)
$script:PgSslMode = 'require'   # RDS는 암호화 연결만 받는다. 로컬 시험 컨테이너에서만 바꾼다

function Get-JarMigrations([string]$JarPath) {
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $zip = [IO.Compression.ZipFile]::OpenRead($JarPath)
    try {
        $items = @()
        foreach ($e in $zip.Entries) {
            if ($e.FullName -match '^BOOT-INF/classes/db/migration/([^/]+\.sql)$') {
                $reader = New-Object IO.StreamReader($e.Open(), [Text.Encoding]::UTF8)
                try { $text = $reader.ReadToEnd() } finally { $reader.Dispose() }
                $items += [pscustomobject]@{ Name = $Matches[1]; HasMarkerTable = ($text -match '(?i)create\s+table\s+mlaa\.env_marker') }
            }
        }
        return @($items | Sort-Object Name)
    } finally { $zip.Dispose() }
}

function Get-StageList([string]$Stage) {
    if ($Stage -eq 'all') { return @('roles', 'migrate', 'marker') }
    return @($Stage)
}

function Get-DbSetupPlan {
    param([hashtable]$Options)
    Assert-DemoEnvName $Options.Environment
    Assert-DemoProfile $Options.Profile
    $null = Read-DemoEnvFile $Options.RepoRoot $Options.Environment
    $stages = Get-StageList $Options.Stage
    $migrations = @()
    if ($stages -contains 'migrate' -or $stages -contains 'marker') {
        if (-not $Options.Jar -or -not (Test-Path -LiteralPath $Options.Jar -PathType Leaf)) { throw '-Jar 에 게시한 지문과 같은 커밋으로 빌드한 서버 jar를 지정한다' }
        $migrations = @(Get-JarMigrations $Options.Jar)
        if ($migrations.Count -eq 0) { throw 'jar 안에 변경 파일(BOOT-INF/classes/db/migration)이 없다 — 서버 실행 jar인지 확인한다' }
        if ($stages -contains 'marker' -and -not ($migrations | Where-Object { $_.HasMarkerTable })) {
            throw 'jar의 변경 파일에 환경 표지 표(mlaa.env_marker)를 만드는 것이 없다 — 표지 표가 든 판으로 다시 빌드한다(서버가 표지 없이는 뜨지 않음)'
        }
    }
    $account = Assert-DemoAccount -Profile $Options.Profile -AccountLast4 $Options.AccountLast4
    $configAccount = Get-DemoConfigValue -Name 'account-id' -Profile $Options.Profile
    if ($configAccount -ne $account) { throw '설정 값 account-id 가 로그인한 계정과 다르다 — 멈춘다' }
    $endpoint = Get-DemoConfigValue -Name 'db-endpoint' -Profile $Options.Profile
    if ($endpoint -notmatch '^([a-z0-9.-]+):(\d+)/(mlaa)$') { throw 'config/db-endpoint 형식이 <주소>:<포트>/mlaa 가 아니다' }
    $dbHost = $Matches[1]; $dbPort = [int]$Matches[2]
    $instance = Get-DemoConfigValue -Name 'server-instance-id' -Profile $Options.Profile
    if ($instance -notmatch '^i-[0-9a-f]{8,17}$') { throw '서버 ID 형식이 아니다' }
    $jarSha = $null; if ($Options.Jar) { $jarSha = Get-FileSha256 $Options.Jar }
    return [pscustomobject]@{
        Account = $account; Profile = $Options.Profile; Stages = $stages; DbHost = $dbHost; DbPort = $dbPort
        Instance = $instance; Jar = $Options.Jar; JarSha = $jarSha; Migrations = $migrations; LocalPort = $Options.LocalPort
    }
}

function Show-DbSetupPlan {
    param($Plan, [bool]$Execute)
    $names = ($Plan.Migrations | ForEach-Object { $_.Name }) -join ', '
    $rows = @(
        @('단계', ($Plan.Stages -join ' → ')),
        @('DB', "$($Plan.DbHost):$($Plan.DbPort)/mlaa (서버 $($Plan.Instance) 경유 포트 포워딩 → 127.0.0.1:$($Plan.LocalPort))")
    )
    if ($Plan.Jar) { $rows += , @('서버 jar', "$($Plan.Jar) sha256 $($Plan.JarSha)"); $rows += , @('jar의 변경 파일', $names) }
    $changes = @()
    if ($Plan.Stages -contains 'roles') { $changes += '[관리자] 역할 mlaa_migrator · mlaa_app · mlaa_maintenance(없을 때만) · mlaa_app · mlaa_migrator 로그인 켜기와 비밀번호(SSM 비밀 값) · DB mlaa 만들기 권한 → mlaa_migrator' }
    if ($Plan.Stages -contains 'migrate') { $changes += "[mlaa_migrator] 변경 파일 적용 — jar의 $($Plan.Migrations.Count)개 가운데 아직 안 한 것만(지우기 금지 · 순서 어김 금지)" }
    if ($Plan.Stages -contains 'marker') { $changes += "[mlaa_migrator] 환경 표지 한 줄(test · $(Format-AccountTail $Plan.Account)) — 이미 있으면 그대로 두고 대조, 다르면 멈춤" }
    $changes += '끝나면 포트 포워딩을 닫는다'
    Write-DemoPlan -Title '시연 DB 첫 준비 미리보기' -Account $Plan.Account -Profile $Plan.Profile -Rows $rows -Changes $changes -Execute $Execute
}

function Get-SecretValue {
    param($Plan, [string]$Name)
    $v = Invoke-DemoAws -Arguments @('ssm', 'get-parameter', '--name', "/mlaa/test/secret/$Name", '--with-decryption', '--query', 'Parameter.Value') -Profile $Plan.Profile -Quiet
    if ([string]::IsNullOrWhiteSpace($v)) { throw "비밀 $Name 이 비어 있다 — put-secrets.sh 를 먼저" }
    return $v
}

# 흔한 설치 위치 — 설치 직후 이 터미널의 PATH가 옛것이라 못 찾는 일이 잦다(그때는 위치와 한 줄 고침을 알린다)
$script:ToolCandidates = @{
    aws = @("$env:ProgramFiles\Amazon\AWSCLIV2\aws.exe")
    'session-manager-plugin' = @("$env:ProgramFiles\Amazon\SessionManagerPlugin\bin\session-manager-plugin.exe")
    psql = @("$env:ProgramFiles\PostgreSQL\*\bin\psql.exe")
    java = @("$env:ProgramFiles\Eclipse Adoptium\jdk-21*\bin\java.exe", "$env:ProgramFiles\Microsoft\jdk-21*\bin\java.exe", "$env:ProgramFiles\Java\jdk-21*\bin\java.exe")
}

function Assert-Tools {
    param([hashtable]$Options)
    $null = Find-DemoTool -Command 'aws' -Label 'AWS 명령줄' -Candidates $script:ToolCandidates.aws
    $null = Find-DemoTool -Command 'session-manager-plugin' -Label '세션 관리 플러그인' -Candidates $script:ToolCandidates['session-manager-plugin']
    $null = Find-DemoTool -Command 'psql' -Label 'psql(15 이상)' -Candidates $script:ToolCandidates.psql
    $psqlText = & psql --version
    if ($LASTEXITCODE -ne 0 -or $psqlText -notmatch '(\d+)\.') { throw 'psql 판을 읽지 못했다(15 이상 필요)' }
    if ([int]$Matches[1] -lt 15) { throw "psql $($Matches[1]) — 15 이상 필요(\getenv)" }
    $java = 'java'
    if ($Options.JavaHome) {
        $java = Join-Path $Options.JavaHome 'bin/java'
    } elseif (-not (Get-Command java -ErrorAction SilentlyContinue)) {
        $jdk = $script:ToolCandidates.java | ForEach-Object { Get-ChildItem -Path $_ -ErrorAction SilentlyContinue } | Select-Object -First 1
        if ($jdk) { throw "java 를 PATH에서 찾지 못했다. 설치된 Java 21이 있다 — 같은 명령에 -JavaHome '$(Split-Path (Split-Path $jdk.FullName -Parent) -Parent)' 를 붙인다" }
        throw 'Java 21이 없다 — 설치한 뒤 터미널을 다시 열거나 -JavaHome 으로 위치를 준다'
    }
    # java -version 은 판 글을 오류 글 쪽으로 낸다. Windows PowerShell 5.1은 멈춤 설정 아래에서 그 글을 모으면
    # 그 한 줄로 멈추므로, 이 호출 동안만 멈춤 설정을 푼다.
    $prevPreference = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try { $ver = (& $java -version 2>&1 | Out-String) } finally { $ErrorActionPreference = $prevPreference }
    if ($ver -notmatch 'version "(\d+)') { throw 'Java를 찾지 못했다' }
    if ([int]$Matches[1] -lt 21) { throw "Java $($Matches[1]) — 21 이상 필요(-JavaHome 으로 지정)" }
    return $java
}

function Start-DbTunnel {
    param($Plan)
    $params = "host=$($Plan.DbHost),portNumber=$($Plan.DbPort),localPortNumber=$($Plan.LocalPort)"
    $argList = @('ssm', 'start-session', '--target', $Plan.Instance, '--document-name', 'AWS-StartPortForwardingSessionToRemoteHost',
        '--parameters', $params, '--region', 'ap-northeast-2', '--profile', $Plan.Profile)
    $logDir = Join-Path $script:WorkRoot 'tunnel'; New-Item -ItemType Directory -Force -Path $logDir | Out-Null
    $proc = Start-Process -FilePath 'aws' -ArgumentList $argList -PassThru -WindowStyle Hidden `
        -RedirectStandardOutput (Join-Path $logDir 'out.log') -RedirectStandardError (Join-Path $logDir 'err.log')
    for ($i = 0; $i -lt 60; $i++) {
        Start-Sleep -Seconds 1
        $client = New-Object Net.Sockets.TcpClient
        try { $client.Connect('127.0.0.1', $Plan.LocalPort); return $proc } catch { } finally { $client.Dispose() }
        if ($proc.HasExited) { throw "포트 포워딩이 끝나 버렸다 — $logDir 의 로그를 본다" }
    }
    Stop-DbTunnel $proc
    throw '포트 포워딩이 60초 안에 열리지 않았다'
}

function Stop-DbTunnel($Proc) {
    if ($Proc -and -not $Proc.HasExited) { & taskkill /PID $Proc.Id /T /F *> $null }
}

# psql 한 번 — 비밀번호는 PGPASSWORD(이 프로세스 환경)로만 넘긴다. SQL은 표준 입력으로.
function Invoke-DemoPsql {
    param($Plan, [string]$User, [string]$Password, [string]$Sql, [string[]]$Vars = @())
    $conn = "host=127.0.0.1 port=$($Plan.LocalPort) dbname=mlaa user=$User sslmode=$($script:PgSslMode) connect_timeout=10"
    $args2 = @($conn, '-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1')
    foreach ($v in $Vars) { $args2 += @('-v', $v) }
    $args2 += @('-f', '-')
    $OutputEncoding = New-Object Text.UTF8Encoding($false)  # 5.1의 표준 입력 기본(ASCII)이 한글 주석을 깨지 않게
    $env:PGPASSWORD = $Password
    try {
        $out = $Sql | & psql @args2
        if ($LASTEXITCODE -ne 0) { throw "psql 실패(사용자 $User)" }
        return $out
    } finally { Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue }
}

function Get-RolesSql([string]$RepoRoot) {
    $base = Get-Content -LiteralPath (Join-Path $RepoRoot $script:RolesSql) -Raw -Encoding UTF8
    return $base + @'

\getenv app_pw MLAA_APP_PW
\getenv migrator_pw MLAA_MIGRATOR_PW
ALTER ROLE mlaa_app LOGIN PASSWORD :'app_pw';
ALTER ROLE mlaa_migrator LOGIN PASSWORD :'migrator_pw';
GRANT CREATE ON DATABASE mlaa TO mlaa_migrator;
'@
}

$script:MarkerSql = @'
SELECT CASE WHEN to_regclass('mlaa.env_marker') IS NULL THEN 'no-table' ELSE 'ok' END;
'@
$script:MarkerInsertSql = @'
INSERT INTO mlaa.env_marker (env, account_id) VALUES (:'env', :'acct') ON CONFLICT (one) DO NOTHING;
SELECT env || '|' || account_id FROM mlaa.env_marker;
'@

# 아래 세 단계 함수는 열린 DB 길(127.0.0.1:<LocalPort>)만 가정한다 — 로컬 시험 컨테이너에도 그대로 쓴다
function Invoke-RolesStage {
    param($Plan, [string]$RepoRoot, [string]$AdminPassword, [string]$AppPassword, [string]$MigratorPassword)
    $env:MLAA_APP_PW = $AppPassword
    $env:MLAA_MIGRATOR_PW = $MigratorPassword
    try { $null = Invoke-DemoPsql $Plan 'mlaa_admin' $AdminPassword (Get-RolesSql $RepoRoot) }
    finally { Remove-Item Env:MLAA_APP_PW, Env:MLAA_MIGRATOR_PW -ErrorAction SilentlyContinue }
}

function Invoke-MigrateStage {
    param($Plan, [string]$RepoRoot, [string]$Java, [string]$MigratorPassword)
    $extract = Join-Path $script:WorkRoot ([Guid]::NewGuid().ToString('N'))
    $null = & $Java '-Djarmode=tools' '-jar' $Plan.Jar 'extract' '--destination' $extract
    if ($LASTEXITCODE -ne 0) { throw 'jar 풀기 실패' }
    try {
        $appJar = Get-ChildItem -LiteralPath $extract -Filter '*.jar' | Select-Object -First 1
        if (-not $appJar) { throw '풀어 낸 jar를 찾지 못했다' }
        $cp = "$($appJar.FullName)$([IO.Path]::PathSeparator)$(Join-Path $extract 'lib/*')"
        $env:FLYWAY_URL = "jdbc:postgresql://127.0.0.1:$($Plan.LocalPort)/mlaa?sslmode=$($script:PgSslMode)"
        $env:FLYWAY_USER = 'mlaa_migrator'
        $env:FLYWAY_PASSWORD = $MigratorPassword
        try {
            # 적용기의 결과 줄(적용 수 · 지금 판)을 화면에 낸다 — 함수의 반환으로 흘러가면 호출 쪽에서 버려진다
            $applied = @(& $Java '-cp' $cp (Join-Path $RepoRoot 'infra/scripts/db/FlywayMigrate.java') 'migrate')
            $code = $LASTEXITCODE
            foreach ($l in $applied) { Write-Host "   $l" }
            if ($code -ne 0) { throw '변경 파일 적용 실패 — 위 글을 본다(비밀번호는 출력되지 않음)' }
        } finally { Remove-Item Env:FLYWAY_URL, Env:FLYWAY_USER, Env:FLYWAY_PASSWORD -ErrorAction SilentlyContinue }
    } finally { Remove-Item -LiteralPath $extract -Recurse -Force -ErrorAction SilentlyContinue }
}

function Invoke-MarkerStage {
    param($Plan, [string]$MigratorPassword)
    $has = Invoke-DemoPsql $Plan 'mlaa_migrator' $MigratorPassword $script:MarkerSql
    if ("$has".Trim() -ne 'ok') { throw '표지 표(mlaa.env_marker)가 DB에 없다 — 변경 파일 단계를 먼저' }
    $row = Invoke-DemoPsql $Plan 'mlaa_migrator' $MigratorPassword $script:MarkerInsertSql @('env=test', "acct=$($Plan.Account)")
    if ("$row".Trim() -ne "test|$($Plan.Account)") { throw 'DB의 환경 표지가 이 환경(test · 이 계정)과 다르다 — 다른 환경의 DB다. 멈춘다(표지를 덮어쓰지 않는다)' }
    Write-Host "   표지: test · $(Format-AccountTail $Plan.Account)"
}

function Invoke-DbFirstSetup {
    param([hashtable]$Options)
    $plan = Get-DbSetupPlan $Options
    Show-DbSetupPlan $plan $Options.Execute
    if (-not $Options.Execute) { return $plan }
    $java = Assert-Tools $Options
    $script:WorkRoot = Resolve-DemoWorkRoot $Options.WorkRoot 'tmp/db-first-setup'
    Write-Host "작업 자리: $($script:WorkRoot)"
    $tunnel = Start-DbTunnel $plan
    try {
        $migratorPw = Get-SecretValue $plan 'db-migrator-password'
        if ($plan.Stages -contains 'roles') {
            Write-Host '1) 역할 · 로그인'
            Invoke-RolesStage $plan $Options.RepoRoot (Get-SecretValue $plan 'db-master-password') (Get-SecretValue $plan 'db-app-password') $migratorPw
        }
        if ($plan.Stages -contains 'migrate') {
            Write-Host '2) 변경 파일'
            Invoke-MigrateStage $plan $Options.RepoRoot $java $migratorPw
        }
        if ($plan.Stages -contains 'marker') {
            Write-Host '3) 환경 표지'
            Invoke-MarkerStage $plan $migratorPw
        }
        Remove-Variable migratorPw -ErrorAction SilentlyContinue
        Write-Host '끝.'
    } finally { Stop-DbTunnel $tunnel }
    return $plan
}

if ($MyInvocation.InvocationName -ne '.') {
    $null = Invoke-DbFirstSetup @{
        RepoRoot = $repoRoot; Environment = $Environment; Profile = $Profile; AccountLast4 = $AccountLast4
        Jar = $Jar; Stage = $Stage; JavaHome = $JavaHome; LocalPort = $LocalPort; WorkRoot = $WorkRoot; Execute = [bool]$Execute
    }
}
