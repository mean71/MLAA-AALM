# 시연 배포 스크립트 셋(deploy-test · db-first-setup · server-first-setup)의 보호 장치와 미리보기를 본다.
# AWS · DB · 서버에 닿지 않는다: aws 명령은 가짜 함수가 받고, 쓰기 호출이 생기면 기록으로 잡는다.
# 실행: powershell -NoProfile -File tools/tests/test_demo_deploy.ps1
$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
$scripts = Join-Path $repo 'infra/scripts'
. (Join-Path $scripts 'deploy-test.ps1')
. (Join-Path $scripts 'db-first-setup.ps1')
. (Join-Path $scripts 'server-first-setup.ps1')
. (Join-Path $scripts 'put-config-value.ps1')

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
        params = @('/mlaa/test/bootstrap/name', '/mlaa/test/bootstrap/email')
        cmdStatus = 'Success'; cmdCode = '0'; cmdOut = '준비됨'; cmdErr = ''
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
        'get-parameter --name /mlaa/test/config/agent-mcp-enabled ' { if ($w.agentEnabled) { return $w.agentEnabled }; $global:LASTEXITCODE = 254; Write-Error 'ParameterNotFound' -ErrorAction Continue; return }
        'get-parameter --name /mlaa/test/config/previous-image ' { if ($w.previous) { return $w.previous }; $global:LASTEXITCODE = 254; Write-Error 'ParameterNotFound' -ErrorAction Continue; return }
        '^ecr describe-images' { return "latest`t$COMMIT" }
        '^s3 cp s3://.*/release.json -' { return (@{ commit = $COMMIT; digest = $w.releaseDigest; image = 'x' } | ConvertTo-Json -Compress) }
        '^ssm describe-parameters' {
            # 거르개의 이름들 가운데 가짜 세계에 있는 것만(값은 돌려주지 않는다 — 진짜 호출도 이름 · 꼴만 준다)
            $asked = @(); if ($line -match 'Values=(\S+)') { $asked = $Matches[1] -split ',' }
            $have = @($asked | Where-Object { ($_ -eq '/mlaa/test/config/origin-verify' -and $w.originVerify) -or ($w.params -contains $_) })
            return ($have -join "`t")
        }
        '^ssm send-command' { return 'cmd-1' }
        '^ssm get-command-invocation .*--query Status' { return $w.cmdStatus }
        '^ssm get-command-invocation .*--query ResponseCode' { return $w.cmdCode }
        '^ssm get-command-invocation .*--query StandardOutputContent' { return $w.cmdOut }
        '^ssm get-command-invocation .*--query StandardErrorContent' { return $w.cmdErr }
        '^ssm put-parameter --cli-input-json file://(\S+)' { $script:lastPut = Get-Content -LiteralPath $Matches[1] -Raw -Encoding UTF8; return '' }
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
Assert-Throws { Invoke-DeployTest (New-Opts @{ Resend = $true }) } '-Bootstrap 과 함께' '-Resend 는 설치와 함께만'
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

# ---- 발견 경로 확인(-AgentEntry) — 바깥 요청은 가짜가 받는다. 응답 꼴의 판정은 test_outside_check.ps1 ----
$script:httpCalls = New-Object System.Collections.Generic.List[string]
function Get-HttpResponse {
    param([string]$Url, [string]$Method = 'GET', [hashtable]$Headers = @{}, [string]$Body)
    $script:httpCalls.Add("$Method $Url")
    return [pscustomobject]@{ Status = 200; ContentType = 'text/html'; CacheControl = ''; WwwAuthenticate = ''; Body = '<!doctype html>' }
}
Reset-World
Assert-Throws { Invoke-DeployTest (New-Opts @{ AgentEntry = 'Maybe' }) } 'Skip · Off · On' '-AgentEntry 값 집합 밖이면 멈춤'
Assert-True ((Get-Writes).Count -eq 0) '-AgentEntry 값이 틀리면 쓰기 호출 0'
Reset-World
$out = Get-Output { $null = Invoke-DeployTest (New-Opts @{}) }
Assert-True ($out -match '발견 경로 확인: -AgentEntry Skip') '미리보기에 발견 경로 모드(기본 Skip)'
Reset-World; $script:httpCalls.Clear()
$out = Get-Output { $null = Invoke-DeployTest (New-Opts @{ Execute = $true }) }
Assert-True ($script:httpCalls.Count -eq 0 -and $out -match '7\) 발견 경로 확인' -and $out -match '보지 않음') 'Skip이면 발견 경로에 요청 0'
Reset-World; $script:httpCalls.Clear()
Assert-Throws { Invoke-DeployTest (New-Opts @{ Execute = $true; AgentEntry = 'Off' }) } '화면 HTML[\s\S]*배포는 끝났다' 'Off: 발견 경로가 화면 HTML이면 멈추고 배포는 끝났다고 알림'
Assert-True ((Get-Writes).Count -eq 5) '발견 경로 확인은 배포 뒤 — 쓰기 5건 그대로(스스로 되돌리지 않음)'
Assert-True (@($script:httpCalls | Where-Object { $_ -match '^GET https://test\.kr\.mlaa\.dev/\.well-known/oauth-authorization-server$' }).Count -eq 1) 'Off: 환경 파일의 공개 주소로 인가 서버 메타데이터를 읽음'
# 켜는 값과 확인 모드 대조 — 어긋나면 바꾸기 전에 멈춘다
Reset-World
$out = Get-Output { $null = Invoke-DeployTest (New-Opts @{}) }
Assert-True ($out -match '에이전트 입구 설정 값' -and $out -match '없음\(꺼짐\)') '미리보기: 켜는 값이 없으면 없음(꺼짐)'
Reset-World; $script:world.agentEnabled = 'true'
$out = Get-Output { $null = Invoke-DeployTest (New-Opts @{ AgentEntry = 'On' }) }
Assert-True ($out -match 'true\(켜짐\)') '미리보기: true면 켜짐'
Reset-World
Assert-Throws { Invoke-DeployTest (New-Opts @{ Execute = $true; AgentEntry = 'On' }) } '-AgentEntry On 인데[\s\S]*없음\(꺼짐\)' 'On인데 값이 없으면 멈춤'
Assert-True ((Get-Writes).Count -eq 0) 'On · 값 없음: 쓰기 호출 0'
Reset-World; $script:world.agentEnabled = 'true'
Assert-Throws { Invoke-DeployTest (New-Opts @{ Execute = $true; AgentEntry = 'Off' }) } '-AgentEntry Off 인데' 'Off인데 값이 true면 멈춤'
Assert-True ((Get-Writes).Count -eq 0) 'Off · 값 true: 쓰기 호출 0'
Reset-World; $script:world.agentEnabled = 'True'
Assert-Throws { Invoke-DeployTest (New-Opts @{}) } 'true · false 가 아니다' '값이 허용 낱말 밖이면(대소문자 포함) 미리보기에서 멈춤'
Reset-World; $script:world.agentEnabled = 'false'
$null = Get-Output { $null = Invoke-DeployTest (New-Opts @{ AgentEntry = 'Off' }) }
Assert-True ((Get-Writes).Count -eq 0) 'Off · 값 false는 진행(미리보기)'
Reset-World; $script:world.agentEnabled = 'true'
$null = Get-Output { $null = Invoke-DeployTest (New-Opts @{ Execute = $true }) }
Assert-True ((Get-Writes).Count -eq 5) 'Skip은 값과 대조하지 않음'

# ---- 첫 서비스 관리자 설치(-Bootstrap) ----
function New-BootOpts([hashtable]$Over) { $o = New-Opts @{ Bootstrap = $true; ImageDigest = $null }; foreach ($k in $Over.Keys) { $o[$k] = $Over[$k] }; return $o }
$RESULT_MADE = '설치 결과 — 상태 첫 관리자 대기 · 운영 조직과 첫 서비스 관리자 계정을 만듦 · 링크 보냄(o**@mlaa.dev) · 링크 기한 2026-12-05 10:00(한국 시간)'

# 미리보기: 무엇을 할지 · 설정 값 이름이 있는지(이름만) · 쓰기 0 · 개인 값을 읽지 않음
Reset-World; $script:world.deployed = $DIGEST
$out = Get-Output { $null = Invoke-DeployTest (New-BootOpts @{}) }
Assert-True ($out -match '첫 서비스 관리자 설치' -and $out -match $DIGEST) '설치 미리보기: 종류 · 지금 배포된 지문'
Assert-True ($out -match '/mlaa/test/bootstrap/name: 있음' -and $out -match '/mlaa/test/bootstrap/email: 있음') '설치 미리보기: 설정 값 이름이 있는지'
Assert-True ($out -match '되돌릴 수 없음' -and $out -match '일회용 컨테이너') '설치 미리보기: 되돌릴 수 없는 DB 줄 · 일회용 컨테이너를 알림'
Assert-True ($out -match '미리보기만 했다') '설치 미리보기: 실행 스위치가 없으면 미리보기만'
Assert-True ((Get-Writes).Count -eq 0) "설치 미리보기: 쓰기 0 (실제: $((Get-Writes) -join ' | '))"
Assert-True (-not ($script:calls | Where-Object { $_ -match 'get-parameter.*/bootstrap/' })) '설치: 첫 관리자 값을 읽지 않는다(이름만 본다)'
Assert-True (-not ($script:calls | Where-Object { $_ -match '/secret/' })) '설치: 비밀 경로를 읽지 않음'

# 멈춤 조건: 값 없음 · 첫 배포 전 · 지문을 따로 줌
Reset-World; $script:world.deployed = $DIGEST; $script:world.params = @('/mlaa/test/bootstrap/name')
$out = Get-Output { try { $null = Invoke-DeployTest (New-BootOpts @{ Execute = $true }) } catch { Write-Host "멈춤: $($_.Exception.Message)" } }
Assert-True ($out -match '/mlaa/test/bootstrap/email: 없음') '값 없음: 미리보기에 없는 이름을 보인다'
$flat = $out -replace "`r?`n", ''   # 화면 폭에서 접힌 줄을 잇는다
Assert-True ($flat -match '멈춤: 첫 관리자 설정 값이 없어 멈춘다: /mlaa/test/bootstrap/email' -and $flat -match 'put-config-value\.ps1') '값 없음: 까닭과 넣는 명령을 알리고 멈춘다'
Assert-True ((Get-Writes).Count -eq 0) '값 없음: -Execute 여도 쓰기 0'
Reset-World
Assert-Throws { Invoke-DeployTest (New-BootOpts @{}) } '첫 배포를 먼저' '설치: 배포된 지문이 없으면 멈춘다'
Reset-World; $script:world.deployed = $DIGEST
Assert-Throws { Invoke-DeployTest (New-BootOpts @{ ImageDigest = $DIGEST }) } '지금 배포된 지문으로만' '설치: 지문을 따로 받지 않는다'
Assert-Throws { Invoke-DeployTest (New-BootOpts @{ Environment = 'prod' }) } '시연\(test\) 전용' '설치: 운영 거부'

# 실행(가짜): 차례 · 방식 · 종료 코드별 결과 글
Reset-World; $script:world.deployed = $DIGEST; $script:world.cmdOut = "$RESULT_MADE"
$r = $null; $out = Get-Output { $script:r = Invoke-DeployTest (New-BootOpts @{ Execute = $true }) }
$w = Get-Writes
Assert-True ($w[0] -match '^s3 cp .*render-env.sh s3://mk1-test-registry-bundles-abc/infra/render-env.sh') '설치 실행 1) 서버 스크립트 올림'
Assert-True ($w[1] -match "^ssm send-command --document-name mk1-test-deploy .*--parameters ImageDigest=$DIGEST,Mode=bootstrap ") '설치 실행 2) 같은 배포 문서 · 방식 bootstrap · 배포된 지문'
Assert-True ($w.Count -eq 2) "설치 실행: 쓰기 2건뿐 — 배포 지문 · 화면은 그대로 (실제 $($w.Count))"
Assert-True ($script:r.Kind -eq '만듦' -and $script:r.ExitCode -eq 0 -and $out -match '끝남 — 만듦') '종료 코드 0 + 만듦 → 만듦'
Assert-True ($out -match [regex]::Escape($RESULT_MADE)) '결과 줄은 서버가 낸 그대로 옮긴다'

Reset-World; $script:world.deployed = $DIGEST; $script:world.cmdOut = '설치 결과 — 상태 설치 끝 · 바꾼 것 없음'
$null = Get-Output { $script:r = Invoke-DeployTest (New-BootOpts @{ Execute = $true }) }
Assert-True ($script:r.Kind -eq '이미 있음 · 바뀐 것 없음' -and $script:r.ExitCode -eq 0) '종료 코드 0 + 바꾼 것 없음 → 이미 있음'

Reset-World; $script:world.deployed = $DIGEST; $script:world.cmdStatus = 'Failed'; $script:world.cmdCode = '1'
$script:world.cmdOut = '설치 결과 — 멈춤: 설정의 첫 관리자 주소가 저장된 주소와 다르다 — 바꾸지 않는다 · 상태 첫 관리자 대기'
$out = Get-Output { $script:r = Invoke-DeployTest (New-BootOpts @{ Execute = $true }) }
Assert-True ($script:r.Kind -eq '멈춤' -and $script:r.ExitCode -eq 1 -and $out -match '바뀐 것 없음') '종료 코드 1 → 멈춤(바뀐 것 없음)'

Reset-World; $script:world.deployed = $DIGEST; $script:world.cmdStatus = 'Failed'; $script:world.cmdCode = '2'
$script:world.cmdOut = '설치 결과 — 상태 첫 관리자 대기 · 운영 조직과 첫 서비스 관리자 계정을 만듦 · 메일을 보내지 못함 — 다시 보내기로(mlaa.bootstrap.resend=true)'
$out = Get-Output { $script:r = Invoke-DeployTest (New-BootOpts @{ Execute = $true }) }
Assert-True ($script:r.Kind -eq '메일 실패' -and $script:r.ExitCode -eq 2 -and $out -match '되돌릴 수 없음' -and $out -match '-Resend') '종료 코드 2 → 메일 실패 · 다시 보내기 안내'

Reset-World; $script:world.deployed = $DIGEST; $script:world.cmdStatus = 'Failed'; $script:world.cmdCode = '3'; $script:world.cmdOut = ''
$script:world.cmdErr = '서버 컨테이너가 이 지문으로 떠 있지 않다 — 배포가 끝난 판에서만 설치한다'
$out = Get-Output { $script:r = Invoke-DeployTest (New-BootOpts @{ Execute = $true }) }
Assert-True ($script:r.Kind -eq '시작하지 않음' -and $script:r.ExitCode -eq 3 -and $out -match '떠 있지 않다') '종료 코드 3 → 시작하지 않음 · 서버 쪽 까닭'

Reset-World; $script:world.deployed = $DIGEST; $script:world.cmdStatus = 'Failed'; $script:world.cmdCode = '1'; $script:world.cmdOut = ''
$script:world.cmdErr = '설치 결과 줄이 없다(종료 코드 1) — 서버가 뜨지 못했다'
$null = Get-Output { $script:r = Invoke-DeployTest (New-BootOpts @{ Execute = $true }) }
Assert-True ($script:r.Kind -eq '실패' -and $script:r.ExitCode -eq 1) '결과 줄 없는 종료 코드 1 → 실패(멈춤과 가른다)'

# 결과 글은 결과 줄만 옮긴다 — 서버 출력에 다른 줄이 섞여도 싣지 않는다
$o = Get-BootstrapOutcome ([pscustomobject]@{ Status = 'Success'; Code = 0; Output = "잡음 https://x/activate?code=ABC`n$RESULT_MADE"; Error = '' })
Assert-True ($o.Lines.Count -eq 1 -and ($o.Lines -join '') -notmatch 'code=') '결과 글에 결과 줄 밖의 글(링크 등)을 싣지 않는다'

Reset-World; $script:world.deployed = $DIGEST; $script:world.cmdOut = '설치 결과 — 상태 첫 관리자 대기 · 쓰지 않은 링크를 거두고 새 링크를 냄 · 링크 보냄(o**@mlaa.dev)'
$out = Get-Output { $script:r = Invoke-DeployTest (New-BootOpts @{ Resend = $true; Execute = $true }) }
Assert-True ((Get-Writes)[1] -match 'Mode=bootstrap-resend ') '-Resend → 방식 bootstrap-resend'
Assert-True ($script:r.Kind -eq '링크 다시 보냄') '-Resend 결과 → 링크 다시 보냄'

# ---- 설정 값 넣기(put-config-value) ----
$pv = @{ RepoRoot = $repo; Environment = 'test'; Profile = 'demo-admin'; AccountLast4 = '9012'; Name = 'bootstrap-email'; Execute = $false; Value = $null }
function New-PvOpts([hashtable]$Over) { $o = $pv.Clone(); foreach ($k in $Over.Keys) { $o[$k] = $Over[$k] }; return $o }
Reset-World; $script:world.params = @()
$out = Get-Output { $null = Invoke-PutConfigValue (New-PvOpts @{}) }
Assert-True ($out -match '/mlaa/test/bootstrap/email — 지금 없음' -and $out -match '미리보기만 했다') '값 넣기 미리보기: 이름 · 있음/없음만'
Assert-True ((Get-Writes).Count -eq 0) '값 넣기 미리보기: 쓰기 0'
foreach ($bad in @('', '   ', '<첫 관리자 주소>', 'ops@example.com', 'not-an-email', "a@b.c`nx")) {
    Reset-World
    Assert-Throws { Invoke-PutConfigValue (New-PvOpts @{ Execute = $true; Value = $bad }) } '' "값 넣기: 받지 않는 값 거부 [$($bad -replace "`n", '\n')]"
    Assert-True ((Get-Writes).Count -eq 0) '값 넣기: 거부하면 쓰기 0'
}
Reset-World; $script:world.params = @(); $script:lastPut = $null
$out = Get-Output { $null = Invoke-PutConfigValue (New-PvOpts @{ Execute = $true; Value = '  Ops.Lead@MLAA.dev ' }) }
$put = $script:lastPut | ConvertFrom-Json
Assert-True ($put.Name -eq '/mlaa/test/bootstrap/email' -and $put.Value -eq 'ops.lead@mlaa.dev' -and $put.Type -eq 'String') '값 넣기: 다듬은 값(소문자 · 공백 없음)을 넣는다'
Assert-True (($put.Tags | ForEach-Object { $_.Key }) -contains 'mk1:env' -and -not $put.Overwrite) '값 넣기: 새로 만들 때 이름표'
Assert-True ($out -match '넣음: /mlaa/test/bootstrap/email' -and $out -notmatch 'ops\.lead') '값 넣기: 「넣음」만 보이고 값은 다시 보이지 않는다'
Assert-True (-not ($script:calls | Where-Object { $_ -match 'ops\.lead' })) '값 넣기: 값이 명령 줄 인자에 없다(입력 파일로만)'
Reset-World; $script:lastPut = $null
$null = Get-Output { $null = Invoke-PutConfigValue (New-PvOpts @{ Name = 'bootstrap-name'; Execute = $true; Value = '김 운영' }) }
$put = $script:lastPut | ConvertFrom-Json
Assert-True ($put.Value -eq '김 운영' -and $put.Overwrite -eq $true -and -not $put.Tags) '값 넣기: 있으면 덮어쓴다(이름표는 처음 한 번)'
Assert-True ((ConvertTo-ConfigValue 'mail-allowlist' 'OFF') -ceq 'OFF') '허용 목록: 낱말 OFF'
Assert-True ((ConvertTo-ConfigValue 'mail-allowlist' ' A@mlaa.dev , b@mlaa.dev,a@mlaa.dev') -eq 'a@mlaa.dev,b@mlaa.dev') '허용 목록: 쉼표로 이은 주소들(다듬고 겹침 없앰)'
Assert-Throws { ConvertTo-ConfigValue 'mail-allowlist' 'off' } 'OFF' '허용 목록: 소문자 off 는 거부'
Assert-Throws { ConvertTo-ConfigValue 'mail-allowlist' 'a@mlaa.dev,,b@mlaa.dev' } '빈 주소' '허용 목록: 빈 칸 거부'
Assert-Throws { ConvertTo-ConfigValue 'alarm-email' 'a@mlaa.dev,b@mlaa.dev' } '이메일' '알림 주소는 하나'
Assert-Throws { Invoke-PutConfigValue (New-PvOpts @{ Environment = 'prod' }) } '시연\(test\) 전용' '값 넣기: 운영 거부'

# ---- 도구 찾기 ----
$toolDir = Resolve-DemoWorkRoot $null ('tmp/tool-' + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Force -Path (Join-Path $toolDir '17/bin') | Out-Null
Set-Content -LiteralPath (Join-Path $toolDir '17/bin/no-such-tool-x.exe') -Value 'x'
Assert-Throws { Find-DemoTool -Command 'no-such-tool-x' -Label '가짜 도구' -Candidates @((Join-Path $toolDir '*/bin/no-such-tool-x.exe')) } '(?s)다시 열거나.*\$env:Path \+=' '도구 찾기: 설치 위치를 찾으면 다시 열기 · 한 줄 고침을 알린다'
Assert-Throws { Find-DemoTool -Command 'no-such-tool-x' -Label '가짜 도구' -Candidates @((Join-Path $toolDir 'none/*.exe')) } '없다' '도구 찾기: 어디에도 없으면 없다고 알린다'
Assert-True ((Find-DemoTool -Command 'powershell' -Label 'PowerShell' -Candidates @()) -match 'powershell') '도구 찾기: PATH에 있으면 그 위치'
Remove-Item -LiteralPath $toolDir -Recurse -Force -ErrorAction SilentlyContinue

# ---- DB 첫 준비 ----
$tmpRoot = Resolve-DemoWorkRoot $null ('tmp/test-demo-deploy-' + [Guid]::NewGuid().ToString('N'))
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

# ---- 작업 자리(임시 폴더) — 드라이브를 박아 두지 않는다 ----
$savedRoot = $env:MLAA_WORK_ROOT
try {
    $env:MLAA_WORK_ROOT = Join-Path $tmpRoot 'from-env'
    $argRoot = Join-Path $tmpRoot 'from-arg'
    Assert-True ((Resolve-DemoWorkRoot $argRoot 'x') -eq (Join-Path $argRoot 'x')) '작업 자리: 인자가 먼저'
    Assert-True ((Resolve-DemoWorkRoot $null 'x') -eq (Join-Path $env:MLAA_WORK_ROOT 'x')) '작업 자리: 인자가 없으면 환경 변수'
    Assert-True (Test-Path -LiteralPath (Join-Path $argRoot 'x') -PathType Container) '작업 자리: 폴더를 만들어 둠'
    Remove-Item Env:MLAA_WORK_ROOT
    $sysRoot = Join-Path ([IO.Path]::GetTempPath()) 'mlaa-work'
    Assert-True ((Resolve-DemoWorkRoot $null 'tmp/probe') -eq (Join-Path $sysRoot 'tmp/probe')) '작업 자리: 둘 다 없으면 시스템 임시 폴더'
    Remove-Item -LiteralPath (Join-Path $sysRoot 'tmp/probe') -Recurse -Force -ErrorAction SilentlyContinue
    # 쓸 수 없는 자리(파일 아래를 폴더로 달라고 함 — 없는 드라이브와 같은 실패)
    $blocker = Join-Path $tmpRoot 'not-a-folder'; Set-Content -LiteralPath $blocker -Value 'x'
    Assert-Throws { Resolve-DemoWorkRoot $blocker 'x' } '작업 자리.*-WorkRoot.*MLAA_WORK_ROOT' '작업 자리: 쓸 수 없으면 고치는 법과 함께 멈춤'
    # DB 첫 준비 — 작업 자리를 못 쓰면 포트 포워딩을 열기 전에 멈춘다
    Reset-World
    $realTools = ${function:Assert-Tools}; $realTunnel = ${function:Start-DbTunnel}
    function Assert-Tools { return 'java' }
    function Start-DbTunnel { $script:calls.Add('TUNNEL'); throw '시험: 포트 포워딩까지 왔다' }
    try {
        Assert-Throws { Invoke-DbFirstSetup (New-DbOpts @{ Execute = $true; WorkRoot = $blocker }) } '작업 자리' 'DB: 작업 자리를 못 쓰면 멈춤'
        Assert-True (-not ($script:calls -contains 'TUNNEL')) 'DB: 작업 자리 확인이 포트 포워딩보다 먼저'
        Assert-True ((Get-Writes).Count -eq 0) 'DB: 작업 자리에서 멈추면 쓰기 0'
    } finally { ${function:Assert-Tools} = $realTools; ${function:Start-DbTunnel} = $realTunnel }
} finally { if ($null -ne $savedRoot) { $env:MLAA_WORK_ROOT = $savedRoot } else { Remove-Item Env:MLAA_WORK_ROOT -ErrorAction SilentlyContinue } }
# 스크립트 · 안내 글에 드라이브 글자가 박힌 경로가 없다(다른 PC · 드라이브 고장에서 멈추지 않게)
$drive = '(?<![A-Za-z])[A-Za-z]:[/\\]'
$scanned = @(Get-ChildItem -LiteralPath (Join-Path $repo 'infra/scripts') -Recurse -File) +
    @(Get-ChildItem -LiteralPath (Join-Path $repo 'tools') -Recurse -File -Include '*.ps1', '*.sh') +
    @(Get-Item -LiteralPath (Join-Path $repo 'docs/로컬-시연.md'))
$hits = @($scanned | Select-String -Pattern $drive -Encoding UTF8 | ForEach-Object { "$($_.Path | Split-Path -Leaf):$($_.LineNumber)" })
Assert-True ($scanned.Count -gt 10) '드라이브 글자: 볼 파일을 찾음'
Assert-True ($hits.Count -eq 0) "드라이브 글자가 박힌 경로 없음 — 걸린 곳: $($hits -join ', ')"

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
