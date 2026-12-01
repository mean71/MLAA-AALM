# 시연(test) 서버 첫 준비 — 담당 PC에서 좁은 시연 실행 프로필로 돈다. 첫 배포 전에 한 번(다시 실행해도 같은 결과).
# 하는 일: server-prep.sh(커밋된 판)를 묶음 버킷 infra/ 에 올림 → SSM 문서 mk1-test-server-prep 실행 →
#         서버가 원본 호스트 인증서(Let's Encrypt, DNS 확인 · 가입 약관 동의 · 메일 주소 없이)를 받고 nginx를 설정한다.
# 기본은 미리보기(읽기만). -Execute 를 붙여야 바꾼다. 비밀값은 읽지 않는다(확인 헤더 값은 서버가 직접 읽음).
# 예) powershell -NoProfile -File infra/scripts/server-first-setup.ps1 -Env test -Profile <시연 실행 프로필> -AccountLast4 1234
[CmdletBinding()]
param(
    [Alias('Env')][string]$Environment,
    [string]$Profile,
    [string]$AccountLast4,
    [switch]$Execute
)
$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
. (Join-Path $PSScriptRoot 'lib/demo-common.ps1')

$script:PrepPath = 'infra/scripts/server-prep.sh'
$script:PrepDocument = 'mk1-test-server-prep'

function Get-ServerPrepPlan {
    param([hashtable]$Options)
    Assert-DemoEnvName $Options.Environment
    Assert-DemoProfile $Options.Profile
    $cfg = Read-DemoEnvFile $Options.RepoRoot $Options.Environment
    $account = Assert-DemoAccount -Profile $Options.Profile -AccountLast4 $Options.AccountLast4
    $p = $Options.Profile
    if ((Get-DemoConfigValue -Name 'account-id' -Profile $p) -ne $account) { throw '설정 값 account-id 가 로그인한 계정과 다르다 — 멈춘다' }
    $bundles = Get-DemoConfigValue -Name 'bundles-bucket' -Profile $p
    $instance = Get-DemoConfigValue -Name 'server-instance-id' -Profile $p
    if ($bundles -notmatch '^mk1-test-[a-z0-9.-]+$') { throw '묶음 버킷이 시연 앞머리(mk1-test-)가 아니다' }
    if ($instance -notmatch '^i-[0-9a-f]{8,17}$') { throw '서버 ID 형식이 아니다' }
    # 확인 헤더 값이 들어 있는지만 본다(값은 좁은 역할이 읽지 못함 — 이름 목록으로 확인)
    $names = Invoke-DemoAws -Arguments @('ssm', 'describe-parameters', '--parameter-filters', 'Key=Name,Values=/mlaa/test/config/origin-verify', '--query', 'Parameters[].Name') -Profile $p
    if ($names -notmatch 'origin-verify') { throw 'config/origin-verify 가 없다 — 담당이 put-secrets.sh 를 먼저 돌린다' }
    Assert-CommittedFile $Options.RepoRoot $script:PrepPath
    $full = Join-Path $Options.RepoRoot $script:PrepPath
    return [pscustomobject]@{ Account = $account; Profile = $p; Host = [string]$cfg.'mk1:host'; Bundles = $bundles; Instance = $instance; Prep = $full; PrepSha = (Get-FileSha256 $full) }
}

function Show-ServerPrepPlan {
    param($Plan, [bool]$Execute)
    $rows = @(
        @('서버', $Plan.Instance),
        @('원본 호스트', "origin.$($Plan.Host)"),
        @('서버 스크립트', "$($script:PrepPath) sha256 $($Plan.PrepSha)")
    )
    $changes = @(
        "s3://$($Plan.Bundles)/infra/server-prep.sh 를 위 판으로 올림",
        "SSM 문서 $($script:PrepDocument) 실행 → 서버가 origin.$($Plan.Host) 인증서를 Let's Encrypt에서 받음(DNS 확인 기록을 하위 영역에 잠깐 씀 · 가입 약관 동의 · 메일 주소 없음)",
        'nginx 설정(443 · 확인 헤더 검사 · /api/ 만 앱으로) 쓰고 켬 → 확인 헤더 없는 요청이 403인지 서버 안에서 확인'
    )
    Write-DemoPlan -Title '시연 서버 첫 준비 미리보기' -Account $Plan.Account -Profile $Plan.Profile -Rows $rows -Changes $changes -Execute $Execute
}

function Invoke-ServerFirstSetup {
    param([hashtable]$Options)
    $plan = Get-ServerPrepPlan $Options
    Show-ServerPrepPlan $plan $Options.Execute
    if (-not $Options.Execute) { return $plan }
    $null = Invoke-DemoAws -Arguments @('s3', 'cp', $plan.Prep, "s3://$($plan.Bundles)/infra/server-prep.sh", '--only-show-errors') -Profile $plan.Profile
    $cmd = Invoke-DemoAws -Arguments @('ssm', 'send-command', '--document-name', $script:PrepDocument, '--instance-ids', $plan.Instance,
        '--comment', 'mk1 test server prep', '--query', 'Command.CommandId') -Profile $plan.Profile
    Wait-DemoCommand -Profile $plan.Profile -Instance $plan.Instance -CommandId $cmd
    $out = Invoke-DemoAws -Arguments @('ssm', 'get-command-invocation', '--command-id', $cmd, '--instance-id', $plan.Instance, '--query', 'StandardOutputContent') -Profile $plan.Profile
    Write-Host $out
    Write-Host '끝: 서버 첫 준비'
    return $plan
}

if ($MyInvocation.InvocationName -ne '.') {
    $null = Invoke-ServerFirstSetup @{ RepoRoot = $repoRoot; Environment = $Environment; Profile = $Profile; AccountLast4 = $AccountLast4; Execute = [bool]$Execute }
}
