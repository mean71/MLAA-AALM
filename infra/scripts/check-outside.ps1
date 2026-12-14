# 배포 뒤 바깥 확인을 혼자 돌린다 — 앞단(CloudFront) · nginx만 바꾼 뒤나 입구를 켜고 끈 뒤에. AWS 자격을 쓰지 않는다(공개 주소에 요청만).
# 보는 것: 화면 200 · /api/v1/me 401 · 에이전트 발견 경로(-AgentEntry 모드 — 뜻은 lib/outside-check.ps1 머리)
# 예) powershell -NoProfile -File infra/scripts/check-outside.ps1 -PublicHost test.kr.mlaa.dev -AgentEntry Off
# 종료 코드: 0 통과 · 1 실패
[CmdletBinding()]
param(
    [string]$PublicHost,
    [string]$AgentEntry = 'Off'
)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'lib/outside-check.ps1')

function Invoke-OutsideCheck {
    param([string]$PublicHost, [string]$AgentEntry)
    Assert-PublicHostName $PublicHost
    Assert-AgentEntryMode $AgentEntry
    $root = Get-HttpResponse "https://$PublicHost/"
    $me = Get-HttpResponse "https://$PublicHost/api/v1/me"
    if ($root.Status -ne 200 -or $me.Status -ne 401) { throw "바깥 확인 실패(화면 $($root.Status) · /api/v1/me $($me.Status) — 기대 200 · 401)" }
    $discovery = Test-AgentDiscovery -PublicHost $PublicHost -Mode $AgentEntry
    return "화면 200 · /api/v1/me 401 · $discovery"
}

if ($MyInvocation.InvocationName -ne '.') {
    try {
        Write-Host (Invoke-OutsideCheck -PublicHost $PublicHost -AgentEntry $AgentEntry)
    } catch {
        Write-Host $_.Exception.Message
        exit 1
    }
}
