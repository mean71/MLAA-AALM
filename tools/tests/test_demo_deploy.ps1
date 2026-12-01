# 시연 배포 스크립트 셋(deploy-test · db-first-setup · server-first-setup)의 보호 장치와 미리보기를 본다.
# AWS · DB · 서버에 닿지 않는다: aws 명령은 가짜 함수가 받고, 쓰기 호출이 생기면 기록으로 잡는다.
# 실행: powershell -NoProfile -File tools/tests/test_demo_deploy.ps1
$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
$scripts = Join-Path $repo 'infra/scripts'
. (Join-Path $scripts 'deploy-test.ps1')
. (Join-Path $scripts 'db-first-setup.ps1')
. (Join-Path $scripts 'server-first-setup.ps1')

$script:passed = 0
function Assert-True($Cond, [string]$What) { if (-not $Cond) { throw "실패: $What" }; $script:passed++ }
function Assert-Throws([scriptblock]$Code, [string]$Pattern, [string]$What) {
    $msg = $null
    try { & $Code *> $null } catch { $msg = $_.Exception.Message }
    if (-not $msg) { throw "실패(멈추지 않음): $What" }
    if ($Pattern -and $msg -notmatch $Pattern) { throw "실패(다른 이유로 멈춤): $What — $msg" }
    $script:passed++
}
function Get-Output([scriptblock]$Code) { return (& $Code 6>&1 | Out-String) }

# ---- 가짜 세계 ----
$ACCOUNT = '123456789012'
$DIGEST = 'sha256:' + ('a' * 64)
$OLD = 'sha256:' + ('b' * 64)
$COMMIT = 'c' * 40
$script:calls = New-Object System.Collections.Generic.List[string]
$script:world = @{}
function Reset-World {
    $script:calls.Clear()
    $script:world = @{
        account = $ACCOUNT; configAccount = $ACCOUNT; deployed = $null; previous = $null
        releaseDigest = $DIGEST; originVerify = $true
    }
}
function aws {
    $global:LASTEXITCODE = 0
    $line = $args -join ' '
    $script:calls.Add($line)
    $w = $script:world
    switch -regex ($line) {
        '^sts get-caller-identity' { return $w.account }
        'get-parameter --name /mlaa/test/config/account-id ' { return $w.configAccount }
        'get-parameter --name /mlaa/test/config/ecr-repo-uri ' { return "$ACCOUNT.dkr.ecr.ap-northeast-2.amazonaws.com/mk1-test-api" }
        'get-parameter --name /mlaa/test/config/bundles-bucket ' { return 'mk1-test-registry-bundles-abc' }
        'get-parameter --name /mlaa/test/config/web-bucket ' { return 'mk1-test-web-webbucket-def' }
        'get-parameter --name /mlaa/test/config/distribution-id ' { return 'E123ABC' }
        'get-parameter --name /mlaa/test/config/server-instance-id ' { return 'i-0123456789abcdef0' }
        'get-parameter --name /mlaa/test/config/deploy-document ' { return 'mk1-test-deploy' }
        'get-parameter --name /mlaa/test/config/db-endpoint ' { return 'mk1-db.xyz.ap-northeast-2.rds.amazonaws.com:5432/mlaa' }
        'get-parameter --name /mlaa/test/config/deployed-image ' { if ($w.deployed) { return $w.deployed }; $global:LASTEXITCODE = 254; Write-Error 'ParameterNotFound' -ErrorAction Continue; return }
        'get-parameter --name /mlaa/test/config/previous-image ' { if ($w.previous) { return $w.previous }; $global:LASTEXITCODE = 254; Write-Error 'ParameterNotFound' -ErrorAction Continue; return }
        '^ecr describe-images' { return "latest`t$COMMIT" }
        '^s3 cp s3://.*/release.json -' { return (@{ commit = $COMMIT; digest = $w.releaseDigest; image = 'x' } | ConvertTo-Json -Compress) }
        '^ssm describe-parameters' { if ($w.originVerify) { return '/mlaa/test/config/origin-verify' }; return '' }
        '^ssm send-command' { return 'cmd-1' }
        '^ssm get-command-invocation .*Status' { return 'Success' }
        '^ssm get-command-invocation' { return '준비됨' }
        '^cloudfront create-invalidation' { return 'I123' }
        default { return '' }
    }
}
function Start-Sleep { }                   # 기다리지 않는다
function Assert-CommittedFile { }          # 커밋 검사는 아래에서 따로 본다
function Get-HttpStatus([string]$Url) { if ($Url -match '/api/v1/me$') { return 401 }; return 200 }
$WRITES = 'put-parameter|send-command|s3 sync|create-invalidation|s3 cp [A-Za-z]:|s3 cp /|start-session|with-decryption'
function Get-Writes { return @($script:calls | Where-Object { $_ -match $WRITES }) }

$base = @{ RepoRoot = $repo; Environment = 'test'; Profile = 'demo-operator'; AccountLast4 = '9012'; ImageDigest = $DIGEST; Execute = $false }
function New-Opts([hashtable]$Over) { $o = $base.Clone(); foreach ($k in $Over.Keys) { $o[$k] = $Over[$k] }; return $o }

# ---- 배포: 미리보기 ----
Reset-World
$out = Get-Output { $null = Invoke-DeployTest (New-Opts @{}) }
Assert-True ($out -match '\*{8}9012') '미리보기에 계정 끝 네 자리'
Assert-True ($out -notmatch $ACCOUNT) '미리보기에 계정 번호 전체가 없음'
Assert-True ($out -match 'ap-northeast-2' -and $out -match 'demo-operator') '미리보기에 리전 · 프로필'
Assert-True ($out -match '첫 배포' -and $out -match $COMMIT) '첫 배포 · 커밋 표시'
Assert-True ($out -match '미리보기만 했다') '실행 스위치가 없으면 미리보기만'
Assert-True ((Get-Writes).Count -eq 0) "미리보기에서 쓰기 호출 0 (실제: $((Get-Writes) -join ' | '))"
Assert-True (-not ($script:calls | Where-Object { $_ -match '/secret/' })) '배포는 비밀 경로를 읽지 않음'

# ---- 배포: 멈춤 조건 ----
Reset-World
Assert-Throws { Invoke-DeployTest (New-Opts @{ Environment = 'prod' }) } '시연\(test\) 전용' '운영 환경 이름'
Assert-Throws { Invoke-DeployTest (New-Opts @{ Profile = 'mlaa-prod' }) } '운영\(prod\)' '운영 프로필 이름'
Assert-Throws { Invoke-DeployTest (New-Opts @{ Profile = '' }) } '기본 프로필' '프로필 없음'
Assert-Throws { Invoke-DeployTest (New-Opts @{ AccountLast4 = '0000' }) } '다르다' '계정 끝 네 자리 다름'
Assert-Throws { Invoke-DeployTest (New-Opts @{ ImageDigest = 'latest' }) } 'sha256' '지문 형식'
Assert-Throws { Invoke-DeployTest (New-Opts @{ Bootstrap = $true }) } '아직 구현 전' '-Bootstrap 자리만'
Assert-Throws { Invoke-DeployTest (New-Opts @{ Seed = $true }) } '아직 구현 전' '-Seed 자리만'
$script:world.configAccount = '999999999999'
Assert-Throws { Invoke-DeployTest (New-Opts @{}) } 'account-id' '설정의 계정이 다름'
Reset-World; $script:world.releaseDigest = $OLD
Assert-Throws { Invoke-DeployTest (New-Opts @{}) } '게시 기록' '화면 묶음과 지문이 다른 판'
Reset-World
Assert-Throws { Invoke-DeployTest (New-Opts @{ Rollback = $true; ImageDigest = $null }) } '직전 지문' '되돌릴 곳 없음'
Assert-True ((Get-Writes).Count -eq 0) '멈춘 경우 쓰기 호출 0'

# ---- 배포: 실행(가짜) — 차례와 이름표 ----
Reset-World
$null = Get-Output { $null = Invoke-DeployTest (New-Opts @{ Execute = $true }) }
$w = Get-Writes
Assert-True ($w[0] -match '^s3 cp .*render-env.sh s3://mk1-test-registry-bundles-abc/infra/render-env.sh') '1) 서버 스크립트 올림'
Assert-True ($w[1] -match "^ssm send-command --document-name mk1-test-deploy .*ImageDigest=$DIGEST") '2) 배포 문서'
Assert-True ($w[2] -match "^s3 sync s3://mk1-test-registry-bundles-abc/web/$COMMIT/ s3://mk1-test-web-webbucket-def/ --delete --exclude release.json") '3) 화면 동기화'
Assert-True ($w[3] -match '^cloudfront create-invalidation --distribution-id E123ABC --paths /\*') '4) 무효화'
Assert-True ($w[4] -match "^ssm put-parameter --name /mlaa/test/config/deployed-image .*$DIGEST.*--tags Key=mk1:project,Value=mlaa Key=mk1:env,Value=test") '5) 첫 기록에 이름표'
Assert-True ($w.Count -eq 5) "첫 배포 쓰기 5건(실제 $($w.Count))"

Reset-World; $script:world.deployed = $OLD; $script:world.previous = 'sha256:' + ('d' * 64)
$null = Get-Output { $null = Invoke-DeployTest (New-Opts @{ Execute = $true }) }
$w = Get-Writes
Assert-True (($w | Where-Object { $_ -match "previous-image --type String --value $OLD --overwrite" }).Count -eq 1) '교체: 직전 지문을 previous-image 로'
Assert-True (($w | Where-Object { $_ -match "deployed-image --type String --value $DIGEST --overwrite" }).Count -eq 1) '교체: 새 지문 덮어쓰기'

Reset-World; $script:world.deployed = $DIGEST; $script:world.previous = $OLD; $script:world.releaseDigest = $OLD
$plan = $null; $null = Get-Output { $script:plan = Invoke-DeployTest (New-Opts @{ Rollback = $true; ImageDigest = $null }) }
Assert-True ($script:plan.Digest -eq $OLD) '되돌리기는 직전 지문을 고른다'

# ---- DB 첫 준비 ----
$tmpRoot = 'D:/mlaa-work/tmp/test-demo-deploy'
New-Item -ItemType Directory -Force -Path $tmpRoot | Out-Null
function New-FakeJar([string]$Path, [bool]$WithMarker) {
    Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem
    if (Test-Path $Path) { Remove-Item $Path -Force }
    $zip = [IO.Compression.ZipFile]::Open($Path, 'Create')
    try {
        $files = @{ 'BOOT-INF/classes/db/migration/V1__schema.sql' = 'CREATE SCHEMA IF NOT EXISTS mlaa;' }
        if ($WithMarker) { $files['BOOT-INF/classes/db/migration/V8__marker.sql'] = 'CREATE TABLE mlaa.env_marker (one boolean);' }
        foreach ($k in $files.Keys) {
            $e = $zip.CreateEntry($k); $s = New-Object IO.StreamWriter($e.Open()); $s.Write($files[$k]); $s.Dispose()
        }
    } finally { $zip.Dispose() }
}
$jarOk = Join-Path $tmpRoot 'ok.jar'; New-FakeJar $jarOk $true
$jarOld = Join-Path $tmpRoot 'old.jar'; New-FakeJar $jarOld $false
$dbBase = @{ RepoRoot = $repo; Environment = 'test'; Profile = 'demo-admin'; AccountLast4 = '9012'; Jar = $jarOk; Stage = 'all'; LocalPort = 15432; Execute = $false }
function New-DbOpts([hashtable]$Over) { $o = $dbBase.Clone(); foreach ($k in $Over.Keys) { $o[$k] = $Over[$k] }; return $o }

Reset-World
$out = Get-Output { $null = Invoke-DbFirstSetup (New-DbOpts @{}) }
Assert-True ($out -match 'roles → migrate → marker') 'DB: 단계 셋 표시'
Assert-True ($out -match 'V1__schema.sql, V8__marker.sql') 'DB: jar의 변경 파일 목록'
Assert-True ($out -match '\*{8}9012' -and $out -notmatch $ACCOUNT) 'DB: 계정 끝 네 자리만'
Assert-True ((Get-Writes).Count -eq 0) 'DB: 미리보기에서 비밀 읽기 · 포트 포워딩 · 쓰기 0'
Assert-Throws { Invoke-DbFirstSetup (New-DbOpts @{ Jar = $jarOld }) } 'env_marker' 'DB: 표지 표 없는 jar는 멈춤'
Assert-Throws { Invoke-DbFirstSetup (New-DbOpts @{ Jar = $null }) } '-Jar' 'DB: jar 없이 변경 파일 단계는 멈춤'
Reset-World
$out = Get-Output { $null = Invoke-DbFirstSetup (New-DbOpts @{ Jar = $null; Stage = 'roles' }) }
Assert-True ($out -match '역할 mlaa_migrator') 'DB: 역할 단계는 jar 없이 미리보기'
Assert-Throws { Invoke-DbFirstSetup (New-DbOpts @{ Environment = 'prod' }) } '시연\(test\) 전용' 'DB: 운영 거부'
$rolesSql = Get-RolesSql $repo
Assert-True ($rolesSql -match "PASSWORD :'app_pw'" -and $rolesSql -match '\\getenv app_pw MLAA_APP_PW') 'DB: 비밀번호는 psql 변수(환경변수)로만'
Assert-True ($script:MarkerInsertSql -match 'ON CONFLICT \(one\) DO NOTHING') 'DB: 표지는 없을 때만 넣고 덮어쓰지 않음'

# ---- 서버 첫 준비 ----
Reset-World
$sBase = @{ RepoRoot = $repo; Environment = 'test'; Profile = 'demo-operator'; AccountLast4 = '9012'; Execute = $false }
$out = Get-Output { $null = Invoke-ServerFirstSetup $sBase }
Assert-True ($out -match 'origin\.test\.kr\.mlaa\.dev' -and $out -match 'Let''s Encrypt') '서버: 원본 호스트 · 인증서 표시'
Assert-True ((Get-Writes).Count -eq 0) '서버: 미리보기 쓰기 0'
$script:world.originVerify = $false
Assert-Throws { Invoke-ServerFirstSetup $sBase } 'origin-verify' '서버: 확인 헤더 값이 없으면 멈춤'
Reset-World
$null = Get-Output { $null = Invoke-ServerFirstSetup ($sBase + @{}) }
$s2 = $sBase.Clone(); $s2.Execute = $true
$null = Get-Output { $null = Invoke-ServerFirstSetup $s2 }
$w = Get-Writes
Assert-True ($w[0] -match 'server-prep.sh s3://mk1-test-registry-bundles-abc/infra/server-prep.sh' -and $w[1] -match '^ssm send-command --document-name mk1-test-server-prep') '서버: 올림 → 준비 문서'

# ---- 환경 파일 · 커밋 검사(진짜 함수) ----
$fakeRoot = Join-Path $tmpRoot 'repo'
New-Item -ItemType Directory -Force -Path (Join-Path $fakeRoot 'infra/config') | Out-Null
$envJson = Get-Content (Join-Path $repo 'infra/config/env.test.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$envJson.'mk1:ssmPrefix' = '/mlaa/prod'
$envJson | ConvertTo-Json | Set-Content (Join-Path $fakeRoot 'infra/config/env.test.json') -Encoding UTF8
Assert-Throws { Read-DemoEnvFile $fakeRoot 'test' } 'ssmPrefix|prod' '환경 파일에 운영 값이 있으면 멈춤'
Assert-True ($null -ne (Read-DemoEnvFile $repo 'test')) '저장소의 env.test.json 은 통과'

. (Join-Path $scripts 'lib/demo-common.ps1')   # 진짜 Assert-CommittedFile 을 다시 읽는다
$gitRoot = Join-Path $tmpRoot 'git'
if (Test-Path $gitRoot) { Remove-Item $gitRoot -Recurse -Force }
New-Item -ItemType Directory -Force -Path $gitRoot | Out-Null
& git -C $gitRoot init -q; & git -C $gitRoot -c user.name=t -c user.email=t@example.invalid commit -q --allow-empty -m init
[IO.File]::WriteAllText((Join-Path $gitRoot 'a.sh'), "echo 1`n")
& git -C $gitRoot -c core.autocrlf=false add a.sh; & git -C $gitRoot -c user.name=t -c user.email=t@example.invalid commit -q -m a
Assert-CommittedFile $gitRoot 'a.sh'; $script:passed++
[IO.File]::WriteAllText((Join-Path $gitRoot 'a.sh'), "echo 2`n")
Assert-Throws { Assert-CommittedFile $gitRoot 'a.sh' } '커밋된 내용과 다르다' '손댄 서버 스크립트는 보내지 않음'
[IO.File]::WriteAllText((Join-Path $gitRoot 'b.sh'), "echo 1`r`n")
& git -C $gitRoot -c core.autocrlf=false add b.sh; & git -C $gitRoot -c core.autocrlf=false -c user.name=t -c user.email=t@example.invalid commit -q -m b
Assert-Throws { Assert-CommittedFile $gitRoot 'b.sh' } 'CRLF' 'CRLF 서버 스크립트는 보내지 않음'
Remove-Item $tmpRoot -Recurse -Force -ErrorAction SilentlyContinue

Write-Host "시연 배포 스크립트 검사: 통과 $script:passed, 실패 0 (AWS · DB · 서버 호출 없음)"
