# 배포 뒤 바깥 확인 — 공개 주소에 실제 요청을 보내 응답 꼴을 본다. AWS 자격 · 비밀값을 쓰지 않는다.
# 쓰는 곳: deploy-test.ps1(배포 끝) · check-outside.ps1(혼자 — 앞단 · nginx만 바꾼 뒤).
# 에이전트 발견 경로 모드(-AgentEntry)
#   Skip: 보지 않는다(앞단에 발견 경로가 들어가기 전의 보통 배포)
#   Off : 입구 꺼짐 — 메타데이터 둘은 404(광고하지 않음): 200이면 실패(꺼졌는데 광고함), 화면 HTML이면 실패(앞단 · nginx가 서버로 안 보냄).
#         토큰 없는 MCP POST는 404, 401이면 실패(입구가 열려 있음)
#   On  : 입구 켜짐 — 메타데이터 둘은 200 JSON 필드 · Cache-Control no-store, 토큰 없는 MCP POST는 401 + resource_metadata,
#         다른 출처 MCP POST는 403
# Windows PowerShell 5.1과 PowerShell 7 모두에서 돈다(삼항 · ?? 연산자를 쓰지 않는다).

$script:AgentEntryModes = @('Skip', 'Off', 'On')

function Assert-AgentEntryMode([string]$Mode) {
    if ($script:AgentEntryModes -notcontains $Mode) { throw "-AgentEntry 는 Skip · Off · On 가운데 하나다(받은 값: '$Mode')" }
}

function Assert-PublicHostName([string]$Name) {
    if ($Name -notmatch '^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$') { throw "공개 호스트 이름 형식이 아니다: '$Name'" }
}

function Get-HeaderText($Headers, [string]$Name) {
    $values = $null
    if ($Headers -and $Headers.TryGetValues($Name, [ref]$values)) { return (@($values) -join ', ') }
    return ''
}

# 응답 하나 — 상태 · 내용 형식 · Cache-Control · WWW-Authenticate · 본문. 넘겨주기(3xx)는 따라가지 않는다. 연결 실패는 상태 0
function Get-HttpResponse {
    param([string]$Url, [string]$Method = 'GET', [hashtable]$Headers = @{}, [string]$Body)
    Add-Type -AssemblyName System.Net.Http
    $handler = New-Object System.Net.Http.HttpClientHandler
    $handler.AllowAutoRedirect = $false
    $client = New-Object System.Net.Http.HttpClient($handler)
    $client.Timeout = [TimeSpan]::FromSeconds(15)
    try {
        $request = New-Object System.Net.Http.HttpRequestMessage((New-Object System.Net.Http.HttpMethod($Method)), $Url)
        foreach ($k in $Headers.Keys) { $null = $request.Headers.TryAddWithoutValidation($k, [string]$Headers[$k]) }
        if ($Body) { $request.Content = New-Object System.Net.Http.StringContent($Body, [System.Text.Encoding]::UTF8, 'application/json') }
        $response = $client.SendAsync($request).GetAwaiter().GetResult()
        $type = ''
        if ($response.Content.Headers.ContentType) { $type = [string]$response.Content.Headers.ContentType.MediaType }
        return [pscustomobject]@{
            Status = [int]$response.StatusCode; ContentType = $type
            CacheControl = (Get-HeaderText $response.Headers 'Cache-Control')
            WwwAuthenticate = (Get-HeaderText $response.Headers 'WWW-Authenticate')
            Body = $response.Content.ReadAsStringAsync().GetAwaiter().GetResult()
        }
    } catch {
        return [pscustomobject]@{ Status = 0; ContentType = ''; CacheControl = ''; WwwAuthenticate = ''; Body = ''; Error = $_.Exception.Message }
    } finally {
        $client.Dispose()
    }
}

function ConvertFrom-JsonOrNull([string]$Text) {
    if ([string]::IsNullOrWhiteSpace($Text)) { return $null }
    try { return ($Text | ConvertFrom-Json) } catch { return $null }
}

function Test-HasField($Json, [string]$Name) { return (@($Json.PSObject.Properties.Name) -contains $Name) }

# 메타데이터 응답 하나를 본다 — 문제 글 목록을 돌려준다(없으면 빈 목록)
function Get-MetadataProblems {
    param([string]$Label, $Response, [bool]$Closed, [scriptblock]$Fields)
    $out = @()
    if ($null -eq $Response) { return @("${Label}: 응답 없음") }
    if ($Response.ContentType -match 'html') { return @("${Label}: 화면 HTML($($Response.Status))이 나옴 — 앞단 · nginx가 이 경로를 서버로 보내지 않음") }
    if ($Closed) {
        if ($Response.Status -eq 404) { return @() }
        if ($Response.Status -eq 200) { return @("${Label}: 200 — 입구가 꺼졌는데 광고함(꺼짐 기대 404)") }
        return @("${Label}: $($Response.Status)(꺼짐 기대 404)")
    }
    if ($Response.Status -ne 200) { return @("${Label}: $($Response.Status)(기대 200 JSON)") }
    if ($Response.ContentType -notmatch 'json') { $out += "${Label}: 내용 형식 '$($Response.ContentType)'(기대 JSON)" }
    $json = ConvertFrom-JsonOrNull $Response.Body
    if ($null -eq $json) { return ($out + "${Label}: 본문이 JSON이 아님") }
    if ($Response.CacheControl -notmatch 'no-store') { $out += "${Label}: Cache-Control에 no-store 없음('$($Response.CacheControl)')" }
    $out += @(& $Fields $json | ForEach-Object { "${Label}: $_" })
    return $out
}

# 모드별 기대와 견준다 — 요청은 하지 않는다(시험이 가짜 응답으로 부른다)
function Get-DiscoveryProblems {
    param([string]$BaseUrl, [string]$Mode, [string]$ProjectId, $Server, $Resource, $McpAnonymous, $McpForeign)
    Assert-AgentEntryMode $Mode
    if ($Mode -eq 'Skip') { return @() }
    $issuer = $BaseUrl
    $resourceUrl = "$BaseUrl/api/mcp/p/$ProjectId"
    $metadataUrl = "$BaseUrl/.well-known/oauth-protected-resource/api/mcp/p/$ProjectId"
    $off = ($Mode -eq 'Off')
    $problems = @()

    $problems += @(Get-MetadataProblems '인가 서버 메타데이터' $Server $off {
        param($j)
        if ($j.issuer -ne $issuer) { "issuer '$($j.issuer)'(기대 $issuer)" }
        if ($j.authorization_endpoint -ne "$issuer/api/oauth2/authorize") { "authorization_endpoint '$($j.authorization_endpoint)'" }
        if ($j.token_endpoint -ne "$issuer/api/oauth2/token") { "token_endpoint '$($j.token_endpoint)'" }
        if ((@($j.code_challenge_methods_supported) -join ',') -ne 'S256') { "code_challenge_methods_supported '$(@($j.code_challenge_methods_supported) -join ',')'(기대 S256 하나)" }
        if (Test-HasField $j 'registration_endpoint') { 'registration_endpoint 가 있음(미리 등록한 프로그램만 받는다)' }
    })
    $problems += @(Get-MetadataProblems '보호 자원 메타데이터' $Resource $off {
        param($j)
        if ($j.resource -ne $resourceUrl) { "resource '$($j.resource)'(기대 $resourceUrl)" }
        if (@($j.authorization_servers) -notcontains $issuer) { "authorization_servers 에 $issuer 없음" }
    })

    if ($null -eq $McpAnonymous) { $problems += 'MCP(토큰 없음): 응답 없음' }
    elseif ($off) {
        if ($McpAnonymous.Status -eq 401) { $problems += 'MCP(토큰 없음): 401 — 입구가 열려 있음(꺼짐 기대 404)' }
        elseif ($McpAnonymous.Status -ne 404) { $problems += "MCP(토큰 없음): $($McpAnonymous.Status)(꺼짐 기대 404)" }
    } else {
        if ($McpAnonymous.Status -ne 401) { $problems += "MCP(토큰 없음): $($McpAnonymous.Status)(켜짐 기대 401)" }
        elseif ($McpAnonymous.WwwAuthenticate -notmatch [regex]::Escape("resource_metadata=`"$metadataUrl`"")) {
            $problems += "MCP(토큰 없음): WWW-Authenticate 에 resource_metadata=`"$metadataUrl`" 없음('$($McpAnonymous.WwwAuthenticate)')"
        }
        if ($null -eq $McpForeign) { $problems += 'MCP(다른 출처): 응답 없음' }
        elseif ($McpForeign.Status -ne 403) { $problems += "MCP(다른 출처): $($McpForeign.Status)(기대 403)" }
    }
    return $problems
}

# 실제로 요청을 보내 본다. 문제가 있으면 멈춘다(throw). 프로젝트 ID는 매번 새 UUID — 있는 프로젝트든 없는 프로젝트든 같은 꼴이어야 한다
function Test-AgentDiscovery {
    param([string]$PublicHost, [string]$Mode)
    Assert-AgentEntryMode $Mode
    if ($Mode -eq 'Skip') { return '발견 경로: 보지 않음(-AgentEntry Skip)' }
    Assert-PublicHostName $PublicHost
    $base = "https://$PublicHost"
    $project = [guid]::NewGuid().ToString()
    $rpc = '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
    $accept = 'application/json, text/event-stream'
    $server = Get-HttpResponse "$base/.well-known/oauth-authorization-server"
    $resource = Get-HttpResponse "$base/.well-known/oauth-protected-resource/api/mcp/p/$project"
    $anon = Get-HttpResponse "$base/api/mcp/p/$project" -Method 'POST' -Headers @{ Accept = $accept } -Body $rpc
    $foreign = $null
    if ($Mode -eq 'On') { $foreign = Get-HttpResponse "$base/api/mcp/p/$project" -Method 'POST' -Headers @{ Accept = $accept; Origin = 'https://outside.invalid' } -Body $rpc }
    $problems = @(Get-DiscoveryProblems -BaseUrl $base -Mode $Mode -ProjectId $project -Server $server -Resource $resource -McpAnonymous $anon -McpForeign $foreign)
    if ($problems.Count -gt 0) { throw "발견 경로 확인 실패 $($problems.Count)건(-AgentEntry $Mode): $($problems -join ' / ')" }
    $summary = "발견 경로($Mode): 인가 서버 메타데이터 $($server.Status) · 보호 자원 메타데이터 $($resource.Status) · 토큰 없는 MCP $($anon.Status)"
    if ($foreign) { $summary += " · 다른 출처 MCP $($foreign.Status)" }
    return $summary
}
