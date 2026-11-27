# Docker·서버를 실행하지 않고 소유권·포트·프로세스 판별만 확인한다.
$ErrorActionPreference = 'Stop'
$path = Join-Path $PSScriptRoot '../local-demo.ps1'
$tokens = $null; $errors = $null
$ast = [Management.Automation.Language.Parser]::ParseFile((Resolve-Path $path), [ref]$tokens, [ref]$errors)
if ($errors.Count) { throw 'PowerShell 문법 오류' }
foreach ($function in $ast.FindAll({ param($node) $node -is [Management.Automation.Language.FunctionDefinitionAst] }, $false)) {
    Invoke-Expression $function.Extent.Text
}
$script:passed = 0
function Assert-Equal($Expected, $Actual) {
    if ($Expected -ne $Actual) { throw "예상=$Expected, 실제=$Actual" }
    $script:passed++
}
function Assert-Throws([scriptblock]$Code) {
    $caught = $false
    try { & $Code } catch { $caught = $true }
    Assert-Equal $true $caught
}
$key = 'test-owner'; $container = 'mlaa-local-demo-test-owner'
$script:foreignLabel = $false
$script:containerExists = $true
function docker {
    $global:LASTEXITCODE = 0
    switch ($args[0]) {
        'ps' { if ($script:containerExists) { return $container } }
        'inspect' { if ($script:foreignLabel) { return 'another-owner' }; return $key }
        default { throw '시험에서 예상하지 않은 Docker 호출' }
    }
}
Assert-Equal $true (Get-Container)
$script:foreignLabel = $true
Assert-Throws { Get-Container }
$script:foreignLabel = $false; $script:containerExists = $false
Assert-Equal $false (Get-Container)
$own = Get-Process -Id $PID
$entry = [pscustomobject]@{ Id = $PID; StartTicks = $own.StartTime.ToUniversalTime().Ticks.ToString() }
Assert-Equal $PID (Get-OwnedProcess $entry).Id
$entry.StartTicks = '0'
Assert-Equal $null (Get-OwnedProcess $entry)
Assert-Equal $null (Get-OwnedProcess $null)
$listener = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, 0)
try {
    $listener.Start()
    $port = $listener.LocalEndpoint.Port
    Assert-Throws { Assert-FreePort $port }
} finally { $listener.Stop() }
Assert-FreePort $port
$script:passed++
Write-Host "로컬 실행 보호 검사: 통과 $script:passed, 실패 0 (외부 명령 실행 없음)"
