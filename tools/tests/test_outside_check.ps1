# 배포 뒤 바깥 확인의 에이전트 발견 경로 판정(lib/outside-check.ps1)과 혼자 돌리는 스크립트(check-outside.ps1)를 본다.
# 바깥에 닿지 않는다: 요청 함수(Get-HttpResponse)를 가짜가 받는다. 응답 꼴은 앱이 내는 메타데이터 · 401 머리와 같게 만든다.
# 실행: powershell -NoProfile -File tools/tests/test_outside_check.ps1
$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
. (Join-Path $repo 'infra/scripts/check-outside.ps1')

$script:passed = 0
function Assert-True($Cond, [string]$What) { if (-not $Cond) { throw "실패: $What" }; $script:passed++ }
function Assert-Throws([scriptblock]$Code, [string]$Pattern, [string]$What) {
    $msg = $null
    try { & $Code *> $null } catch { $msg = $_.Exception.Message }
    if (-not $msg) { throw "실패(멈추지 않음): $What" }
    if ($Pattern -and $msg -notmatch $Pattern) { throw "실패(다른 이유로 멈춤): $What — $msg" }
    $script:passed++
}

$BASE = 'https://test.example.dev'
$PID_ = '0199a5c0-0000-7000-8000-0000000000aa'
$NOSTORE = 'no-cache, no-store, max-age=0, must-revalidate'
function New-Res([int]$Status, [string]$Type = '', [string]$Body = '', [string]$Cache = '', [string]$Auth = '') {
    return [pscustomobject]@{ Status = $Status; ContentType = $Type; CacheControl = $Cache; WwwAuthenticate = $Auth; Body = $Body }
}
function Get-ServerJson([hashtable]$Over = @{}) {
    $j = [ordered]@{
        issuer = $BASE; authorization_endpoint = "$BASE/api/oauth2/authorize"; token_endpoint = "$BASE/api/oauth2/token"
        revocation_endpoint = "$BASE/api/oauth2/revoke"; response_types_supported = @('code')
        grant_types_supported = @('authorization_code', 'refresh_token'); code_challenge_methods_supported = @('S256')
        token_endpoint_auth_methods_supported = @('none'); scopes_supported = @('read', 'write')
        authorization_response_iss_parameter_supported = $true
    }
    foreach ($k in $Over.Keys) { $j[$k] = $Over[$k] }
    return ($j | ConvertTo-Json -Compress)
}
function Get-ResourceJson([string]$Project = $PID_) {
    return ([ordered]@{ resource = "$BASE/api/mcp/p/$Project"; authorization_servers = @($BASE); bearer_methods_supported = @('header'); scopes_supported = @('read', 'write') } | ConvertTo-Json -Compress)
}
$okServer = New-Res 200 'application/json' (Get-ServerJson) $NOSTORE
$okResource = New-Res 200 'application/json' (Get-ResourceJson) $NOSTORE
$challenge = "Bearer resource_metadata=`"$BASE/.well-known/oauth-protected-resource/api/mcp/p/$PID_`", scope=`"read`""
$html = New-Res 200 'text/html' '<!doctype html><div id="root"></div>' 'max-age=0'
function Check([string]$Mode, $Server, $Resource, $Anon, $Foreign) {
    return ,@(Get-DiscoveryProblems -BaseUrl $BASE -Mode $Mode -ProjectId $PID_ -Server $Server -Resource $Resource -McpAnonymous $Anon -McpForeign $Foreign)
}

# ---- 모드 값 ----
Assert-Throws { Assert-AgentEntryMode 'Enabled' } 'Skip · Off · On' '모드 집합 밖'
Assert-Throws { Assert-PublicHostName 'https://test.example.dev' } '형식' '호스트 이름에 주소 꼴'
Assert-True ((Check 'Skip' $null $null $null $null).Count -eq 0) 'Skip은 아무것도 보지 않음'

# ---- Off(입구 꺼짐) ----
$gone = New-Res 404 'application/problem+json'
Assert-True ((Check 'Off' $gone $gone $gone $null).Count -eq 0) 'Off: 메타데이터 404 · MCP 404 통과'
$p = Check 'Off' $okServer $okResource $gone $null
Assert-True ($p.Count -eq 2 -and @($p | Where-Object { $_ -match '꺼졌는데 광고함' }).Count -eq 2) "Off: 메타데이터 200이면 꺼졌는데 광고한다고 잡음($($p -join ' / '))"
$p = Check 'Off' $gone $gone (New-Res 405) $null
Assert-True ($p.Count -eq 1 -and $p[0] -match '꺼짐 기대 404') 'Off: MCP 405도 실패(닫힌 입구는 404 하나)'
$p = Check 'Off' $html $html $gone $null
Assert-True ($p.Count -eq 2 -and ($p -join ' ') -match '화면 HTML' -and ($p -join ' ') -match '서버로 보내지 않음') "Off: 화면 HTML 둘을 앞단 경로 없음으로 잡음($($p -join ' / '))"
$p = Check 'Off' $gone $gone (New-Res 401 '' '' '' $challenge) $null
Assert-True ($p.Count -eq 1 -and $p[0] -match '입구가 열려 있음') 'Off: MCP 401이면 입구가 열려 있다고 잡음'
$p = Check 'Off' (New-Res 502 'text/plain') $gone $gone $null
Assert-True ($p.Count -eq 1 -and $p[0] -match '502') 'Off: 404 밖의 상태는 실패'

# ---- On(입구 켜짐) ----
$okAnon = New-Res 401 'application/json' '' $NOSTORE $challenge
Assert-True ((Check 'On' $okServer $okResource $okAnon (New-Res 403)).Count -eq 0) 'On: 앱이 내는 꼴 그대로면 통과'
$p = Check 'On' (New-Res 404) $okResource $okAnon (New-Res 403)
Assert-True ($p.Count -eq 1 -and $p[0] -match '기대 200 JSON\)') 'On: 메타데이터 404는 실패'
$bad = New-Res 200 'application/json' (Get-ServerJson @{ issuer = 'http://localhost:8080'; registration_endpoint = "$BASE/register"; code_challenge_methods_supported = @('plain', 'S256') }) 'max-age=60'
$p = Check 'On' $bad $okResource $okAnon (New-Res 403)
$t = $p -join ' / '
Assert-True ($p.Count -eq 4 -and $t -match 'issuer' -and $t -match 'registration_endpoint' -and $t -match 'S256' -and $t -match 'no-store') "On: 발급자 · 등록 끝점 · 증명 방식 · 캐시를 각각 잡음($t)"
$p = Check 'On' $okServer (New-Res 200 'application/json' (Get-ResourceJson '11111111-1111-1111-1111-111111111111') $NOSTORE) $okAnon (New-Res 403)
Assert-True ($p.Count -eq 1 -and $p[0] -match 'resource') 'On: 보호 자원 주소가 물은 프로젝트와 다르면 실패'
$p = Check 'On' $okServer (New-Res 200 'application/json' 'not json' $NOSTORE) $okAnon (New-Res 403)
Assert-True ($p.Count -eq 1 -and $p[0] -match 'JSON이 아님') 'On: 본문이 JSON이 아니면 실패'
$p = Check 'On' $okServer $okResource (New-Res 401 '' '' '' 'Bearer') (New-Res 403)
Assert-True ($p.Count -eq 1 -and $p[0] -match 'resource_metadata') 'On: 401에 resource_metadata 없으면 실패'
$p = Check 'On' $okServer $okResource (New-Res 404) (New-Res 404)
Assert-True ($p.Count -eq 2 -and ($p -join ' ') -match '켜짐 기대 401' -and ($p -join ' ') -match '기대 403') 'On: MCP 404(끝점 없음) · 다른 출처 403 아님을 잡음'

# ---- 실제 요청 차례(가짜 요청 함수) ----
$script:http = New-Object System.Collections.Generic.List[object]
$script:reply = @{}
function Get-HttpResponse {
    param([string]$Url, [string]$Method = 'GET', [hashtable]$Headers = @{}, [string]$Body)
    $script:http.Add([pscustomobject]@{ Url = $Url; Method = $Method; Headers = $Headers; Body = $Body })
    $project = ''; if ($Url -match '/api/mcp/p/([0-9a-f-]{36})$') { $project = $Matches[1] }
    if ($Url -match '/\.well-known/oauth-authorization-server$') { return $script:reply.server }
    if ($Url -match '/\.well-known/oauth-protected-resource/api/mcp/p/') {
        if ($script:reply.entryOpen) { return (New-Res 200 'application/json' (Get-ResourceJson $project) $NOSTORE) }
        return (New-Res 404 'application/problem+json')
    }
    if ($Url -match '/api/mcp/p/') {
        if ($Headers.Origin) { return (New-Res 403) }
        if ($script:reply.entryOpen) { return (New-Res 401 '' '' $NOSTORE "Bearer resource_metadata=`"$BASE/.well-known/oauth-protected-resource/api/mcp/p/$project`", scope=`"read`"") }
        return (New-Res 404)
    }
    if ($Url -match '/api/v1/me$') { return (New-Res 401) }
    return (New-Res 200 'text/html')
}
$script:reply = @{ server = $okServer; entryOpen = $true }
$msg = Test-AgentDiscovery -PublicHost 'test.example.dev' -Mode 'On'
Assert-True ($msg -match '발견 경로\(On\)' -and $msg -match '다른 출처 MCP 403') "On: 요약 글($msg)"
Assert-True ($script:http.Count -eq 4) "On: 요청 넷(실제 $($script:http.Count))"
$mcp = @($script:http | Where-Object { $_.Url -match '^https://[^/]+/api/mcp/p/' })
Assert-True ($mcp.Count -eq 2 -and @($mcp | Where-Object { $_.Method -ne 'POST' }).Count -eq 0) 'On: MCP는 POST 둘'
Assert-True (@($mcp | Where-Object { $_.Headers.Origin -eq 'https://outside.invalid' }).Count -eq 1) 'On: 다른 출처는 하나만'
Assert-True (@($script:http | Where-Object { $_.Url -notmatch '^https://test\.example\.dev/' }).Count -eq 0) '요청은 https 공개 주소로만'
Assert-True (@($script:http | Where-Object { $_.Headers.Authorization }).Count -eq 0) '토큰을 보내지 않음'
$ids = @($script:http | Where-Object { $_.Url -match 'mcp/p/([0-9a-f-]{36})$' } | ForEach-Object { $Matches[1] } | Sort-Object -Unique)
Assert-True ($ids.Count -eq 1) '한 번의 확인은 같은 새 프로젝트 ID 하나로'

$script:http.Clear(); $script:reply = @{ server = $gone; entryOpen = $false }
$msg = Test-AgentDiscovery -PublicHost 'test.example.dev' -Mode 'Off'
Assert-True ($msg -match '토큰 없는 MCP 404' -and $script:http.Count -eq 3) 'Off: 다른 출처는 보내지 않음(요청 셋)'
$script:http.Clear(); $script:reply = @{ server = $okServer; entryOpen = $true }
Assert-Throws { Test-AgentDiscovery -PublicHost 'test.example.dev' -Mode 'Off' } '입구가 열려 있음' 'Off인데 열려 있으면 멈춤'
$script:http.Clear()
Assert-True ((Test-AgentDiscovery -PublicHost 'test.example.dev' -Mode 'Skip') -match '보지 않음' -and $script:http.Count -eq 0) 'Skip은 요청 0'

# ---- 혼자 돌리는 스크립트 ----
$script:http.Clear(); $script:reply = @{ server = $html; entryOpen = $false }
Assert-Throws { Invoke-OutsideCheck -PublicHost 'test.example.dev' -AgentEntry 'Off' } '화면 HTML' '혼자: 앞단 경로가 없으면 실패'
$script:reply = @{ server = $gone; entryOpen = $false }
$msg = Invoke-OutsideCheck -PublicHost 'test.example.dev' -AgentEntry 'Off'
Assert-True ($msg -match '^화면 200 · /api/v1/me 401 · 발견 경로\(Off\)') "혼자: 화면 · 사람 API · 발견 경로 요약($msg)"
Assert-Throws { Invoke-OutsideCheck -PublicHost 'test.example.dev' -AgentEntry 'Yes' } 'Skip · Off · On' '혼자: 모드 값 검사'

Write-Host "바깥 확인 검사: 통과 $script:passed, 실패 0 (바깥 요청 없음)"
