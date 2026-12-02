# 담당이 넣는 시연(test) 설정 값을 꼴을 검사해 SSM에 넣는다 — 담당 PC에서 담당이 관리자 프로필로 실행한다.
# 값은 명령 줄 인자로 받지 않는다(셸 기록에 남지 않게). 실행하면 값을 한 번 묻고, 꼴이 맞을 때만 넣는다. 넣은 뒤 값은 다시 보이지 않고 「넣음」만.
# 넣을 수 있는 값(이름 → SSM 이름 · 꼴):
#   bootstrap-name  → /mlaa/test/bootstrap/name      첫 서비스 관리자 표시 이름(1 ~ 200자, 줄바꿈 · <> 없음)
#   bootstrap-email → /mlaa/test/bootstrap/email     첫 서비스 관리자 주소(이메일 꼴 — 메일 허용 목록이 OFF가 아니면 그 안의 주소)
#   alarm-email     → /mlaa/test/config/alarm-email  알림 받을 담당 주소(이메일 꼴 — 메일 · 감시 스택을 올릴 때 읽힌다)
#   mail-allowlist  → /mlaa/test/config/mail-allowlist  쉼표로 이은 받는 주소들, 또는 낱말 OFF(허용 목록 끔 — 모든 주소로 보냄)
#   contact-email   → /mlaa/test/config/contact-email   공개 페이지의 문의 주소(이메일 꼴 — 배포 때 읽힌다, 없으면 배포가 멈춘다)
# 예시 글(꺾쇠 자리 표시 · example 도메인)은 받지 않는다. 기본은 미리보기(이름이 있는지만 봄). -Execute 를 붙여야 값을 묻고 넣는다.
# 예) powershell -NoProfile -File infra/scripts/put-config-value.ps1 -Env test -Profile <관리자 프로필> -AccountLast4 1234 -Name bootstrap-email -Execute
[CmdletBinding()]
param(
    [Alias('Env')][string]$Environment,
    [string]$Profile,
    [string]$AccountLast4,
    [ValidateSet('bootstrap-name', 'bootstrap-email', 'alarm-email', 'mail-allowlist', 'contact-email')][string]$Name,
    [switch]$Execute
)
$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
. (Join-Path $PSScriptRoot 'lib/demo-common.ps1')

$script:ConfigValueNames = @{
    'bootstrap-name' = '/mlaa/test/bootstrap/name'
    'bootstrap-email' = '/mlaa/test/bootstrap/email'
    'alarm-email' = '/mlaa/test/config/alarm-email'
    'mail-allowlist' = '/mlaa/test/config/mail-allowlist'
    'contact-email' = '/mlaa/test/config/contact-email'
}
$script:EmailPattern = '^[^@\s<>",;]+@[^@\s<>",;]+\.[^@\s<>",;]+$'

function Assert-NotExampleText([string]$Value) {
    if ($Value -match '[<>]') { throw '값에 꺾쇠(< >)가 있다 — 예시 글의 자리 표시를 그대로 넣은 것 같다. 실제 값을 넣는다' }
    if ($Value -match '(?i)@(example\.(com|org|net)|[a-z0-9.-]+\.(example|invalid))$' -or $Value -match '(?i)\bexample\.(com|org|net)\b') {
        throw '예시 도메인(example.com 등)은 받지 않는다 — 실제 주소를 넣는다'
    }
}

function Assert-EmailValue([string]$Value) {
    if ($Value.Length -gt 254 -or $Value -notmatch $script:EmailPattern) { throw '이메일 주소 꼴이 아니다(이름@도메인)' }
    Assert-NotExampleText $Value
}

# 값의 꼴을 검사하고 넣을 모양(앞뒤 공백 제거 · 주소는 소문자)으로 돌려준다. 맞지 않으면 까닭만 알리고 멈춘다(값은 싣지 않음)
function ConvertTo-ConfigValue {
    param([string]$Name, [string]$Value)
    if ($null -eq $Value) { $Value = '' }
    $v = $Value.Trim()
    if ($v.Length -eq 0) { throw '빈 값은 넣지 않는다' }
    if ($v -match '[\r\n\t]') { throw '값에 줄바꿈 · 탭이 있다' }
    switch ($Name) {
        'bootstrap-name' {
            if ($v.Length -gt 200) { throw '이름은 200자 이하여야 한다' }
            Assert-NotExampleText $v
            return $v
        }
        'mail-allowlist' {
            if ($v -ceq 'OFF') { return 'OFF' }
            if ($v -ieq 'off') { throw '허용 목록을 끄려면 대문자 낱말 OFF 를 넣는다' }
            $items = @($v -split ',' | ForEach-Object { $_.Trim().ToLowerInvariant() })
            if (@($items | Where-Object { $_ -eq '' }).Count -gt 0) { throw '쉼표 사이에 빈 주소가 있다' }
            foreach ($i in $items) { Assert-EmailValue $i }
            return (@($items | Select-Object -Unique) -join ',')
        }
        default {
            $lower = $v.ToLowerInvariant()
            Assert-EmailValue $lower
            return $lower
        }
    }
}

function Get-PutValuePlan {
    param([hashtable]$Options)
    Assert-DemoEnvName $Options.Environment
    Assert-DemoProfile $Options.Profile
    if (-not $Options.Name -or -not $script:ConfigValueNames.ContainsKey($Options.Name)) {
        throw "-Name 은 $((@($script:ConfigValueNames.Keys) | Sort-Object) -join ' · ') 가운데 하나다"
    }
    $null = Read-DemoEnvFile $Options.RepoRoot $Options.Environment
    $account = Assert-DemoAccount -Profile $Options.Profile -AccountLast4 $Options.AccountLast4
    $full = $script:ConfigValueNames[$Options.Name]
    $exists = (@(Get-DemoParameterNames -Names @($full) -Profile $Options.Profile) -contains $full)
    return [pscustomobject]@{ Account = $account; Profile = $Options.Profile; Name = $Options.Name; FullName = $full; Exists = $exists }
}

# 값은 임시 파일의 입력 JSON으로만 넘긴다 — 명령 줄 · 프로세스 목록에 남지 않고, 5.1의 따옴표 깨짐도 피한다
function Write-ConfigValue {
    param($Plan, [string]$Value)
    $req = [ordered]@{ Name = $Plan.FullName; Type = 'String'; Value = $Value }
    if ($Plan.Exists) {
        $req.Overwrite = $true
    } else {
        $req.Tags = @(
            @{ Key = 'mk1:project'; Value = 'mlaa' }, @{ Key = 'mk1:env'; Value = 'test' }, @{ Key = 'mk1:managed-by'; Value = 'script' }
        )
    }
    $tmp = [IO.Path]::GetTempFileName()
    try {
        [IO.File]::WriteAllText($tmp, ($req | ConvertTo-Json -Depth 4 -Compress), (New-Object Text.UTF8Encoding($false)))
        $null = Invoke-DemoAws -Arguments @('ssm', 'put-parameter', '--cli-input-json', "file://$tmp") -Profile $Plan.Profile -Quiet
    } finally { Remove-Item -LiteralPath $tmp -Force -ErrorAction SilentlyContinue }
}

function Invoke-PutConfigValue {
    param([hashtable]$Options)
    $plan = Get-PutValuePlan $Options
    $what = '새로 만듦(이름표 mk1:project · mk1:env · mk1:managed-by)'; if ($plan.Exists) { $what = '덮어씀(옛 값은 SSM 판 기록에 남음)' }
    Write-DemoPlan -Title '시연 설정 값 넣기 미리보기' -Account $plan.Account -Profile $plan.Profile `
        -Rows @(, @('설정 값', "$($plan.FullName) — 지금 $(if ($plan.Exists) { '있음' } else { '없음' })")) `
        -Changes @("$($plan.FullName) 에 값을 넣음 — $what. 값은 실행 때 한 번 묻고 화면에 다시 내지 않는다") -Execute $Options.Execute
    if (-not $Options.Execute) { return $plan }
    $raw = $Options.Value
    if ($null -eq $raw) { $raw = Read-Host "$($plan.Name) 값(예시 글이 아닌 실제 값)" }
    $value = ConvertTo-ConfigValue -Name $plan.Name -Value $raw
    Remove-Variable raw -ErrorAction SilentlyContinue
    Write-ConfigValue $plan $value
    Remove-Variable value -ErrorAction SilentlyContinue
    Write-Host "넣음: $($plan.FullName)"
    return $plan
}

if ($MyInvocation.InvocationName -ne '.') {
    $null = Invoke-PutConfigValue @{
        RepoRoot = $repoRoot; Environment = $Environment; Profile = $Profile; AccountLast4 = $AccountLast4
        Name = $Name; Execute = [bool]$Execute; Value = $null
    }
}
