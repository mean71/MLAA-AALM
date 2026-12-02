# 하위 영역 스택의 이름 서버 출력을 읽어 위임 기록 파일(delegate.json)을 만든다.
# 읽기만 하고 파일 하나를 쓴다(AWS를 바꾸지 않음). 실제 위임 기록은 담당이 파일을 눈으로 확인한 뒤 따로 넣는다.
# 파일은 표식 글자(BOM) 없는 UTF-8로 쓴다 — Windows PowerShell 5.1의 `Set-Content -Encoding utf8`은 표식을 붙이고,
# 명령줄 도구(aws route53 … --change-batch file://…)는 표식이 붙은 파일을 읽지 못한다.
# 시험: powershell -NoProfile -File tools/tests/test_make_delegation.ps1
param(
  [Parameter(Mandatory = $true)][string]$Stack,
  [Parameter(Mandatory = $true)][string]$Zone,
  [Parameter(Mandatory = $true)][string]$Profile,
  [string]$Out = 'delegate.json'
)
$ErrorActionPreference = 'Stop'

$raw = aws cloudformation describe-stacks --stack-name $Stack --query "Stacks[0].Outputs[?OutputKey=='NameServers'].OutputValue" --output text --profile $Profile
if ([string]::IsNullOrWhiteSpace($raw) -or $raw -eq 'None') { throw "스택 $Stack 에서 NameServers 출력을 못 읽었다" }

$servers = $raw.Trim().Split(',') | ForEach-Object { $_.Trim() } | Where-Object { $_ -ne '' }
if ($servers.Count -ne 4) { throw "이름 서버가 4개여야 한다(읽은 수: $($servers.Count))" }

$records = @($servers | ForEach-Object { @{ Value = $_ } })
$batch = @{
  Comment = "mk1 하위 영역 위임: $Zone"
  Changes = @(@{
    Action = 'UPSERT'
    ResourceRecordSet = @{ Name = $Zone; Type = 'NS'; TTL = 300; ResourceRecords = $records }
  })
}
$json = $batch | ConvertTo-Json -Depth 6
$path = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Out)
[System.IO.File]::WriteAllText($path, $json, (New-Object System.Text.UTF8Encoding($false)))
Write-Host "만듦: $Out — 이름 서버 $($servers.Count)개. 넣기 전에 파일을 열어 눈으로 확인한다."
