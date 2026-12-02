# 위임 기록 파일 스크립트(make-delegation)를 본다 — AWS에 닿지 않는다(aws 명령은 가짜 함수가 받는다).
# 가짜 함수가 부르는 쪽(스크립트)의 범위에서 돌므로 가짜 값은 전역 변수로 넘긴다.
# 실행: powershell -NoProfile -File tools/tests/test_make_delegation.ps1
$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
$script = Join-Path $repo 'infra/scripts/make-delegation.ps1'

$script:passed = 0
function Assert-True($Cond, [string]$What) { if (-not $Cond) { throw "실패: $What" }; $script:passed++ }

$global:Mk1FakeOutput = ''
$global:Mk1FakeArgs = ''
function aws { $global:Mk1FakeArgs = $args -join ' '; $global:LASTEXITCODE = 0; return $global:Mk1FakeOutput }

$dir = Join-Path ([System.IO.Path]::GetTempPath()) ("mk1-delegation-" + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $dir | Out-Null
try {
    # 1. 이름 서버 넷 → 표식 글자 없는 UTF-8 JSON 한 장
    $global:Mk1FakeOutput = 'ns-1.awsdns-01.org, ns-2.awsdns-02.co.uk,ns-3.awsdns-03.com,ns-4.awsdns-04.net'
    $out = Join-Path $dir 'delegate.json'
    & $script -Stack mk1-test-dns -Zone test.kr.mlaa.dev -Profile demo -Out $out 6> $null
    $bytes = [System.IO.File]::ReadAllBytes($out)
    Assert-True ($bytes.Length -gt 3) '파일이 써졌다'
    Assert-True (-not ($bytes[0] -eq 0xEF -and $bytes[1] -eq 0xBB -and $bytes[2] -eq 0xBF)) '표식 글자(BOM)가 없다'
    $text = [System.Text.Encoding]::UTF8.GetString($bytes)
    Assert-True ($text.TrimStart().StartsWith('{')) '첫 글자가 JSON 여는 괄호다'
    $doc = $text | ConvertFrom-Json
    $set = $doc.Changes[0].ResourceRecordSet
    Assert-True ($doc.Changes[0].Action -eq 'UPSERT') '동작은 UPSERT 하나'
    Assert-True ($set.Name -eq 'test.kr.mlaa.dev' -and $set.Type -eq 'NS') 'NS 기록 · 영역 이름'
    Assert-True (@($set.ResourceRecords).Count -eq 4) '이름 서버 넷'
    Assert-True ((@($set.ResourceRecords | ForEach-Object { $_.Value }) -join ',') -eq 'ns-1.awsdns-01.org,ns-2.awsdns-02.co.uk,ns-3.awsdns-03.com,ns-4.awsdns-04.net') '공백을 지운 이름 서버 값'
    Assert-True ($doc.Comment -eq 'mk1 하위 영역 위임: test.kr.mlaa.dev') '설명의 한글이 깨지지 않았다'
    Assert-True ($global:Mk1FakeArgs -match 'describe-stacks' -and $global:Mk1FakeArgs -match 'mk1-test-dns' -and $global:Mk1FakeArgs -match '--profile demo') '읽기 명령 하나 — 스택 · 프로필'

    # 2. 상대 경로도 지금 위치 기준으로 쓴다
    Push-Location $dir
    try { & $script -Stack mk1-test-dns -Zone test.kr.mlaa.dev -Profile demo -Out 'rel.json' 6> $null } finally { Pop-Location }
    Assert-True (Test-Path (Join-Path $dir 'rel.json')) '상대 경로는 지금 위치에'

    # 3. 이름 서버가 넷이 아니거나 출력이 없으면 파일을 쓰지 않고 멈춘다
    foreach ($bad in @('ns-1.a,ns-2.b,ns-3.c', 'None', '')) {
        $global:Mk1FakeOutput = $bad
        $badOut = Join-Path $dir 'bad.json'
        $stopped = $false
        try { & $script -Stack mk1-test-dns -Zone test.kr.mlaa.dev -Profile demo -Out $badOut 6> $null } catch { $stopped = $true }
        Assert-True $stopped "멈춤: '$bad'"
        Assert-True (-not (Test-Path $badOut)) "파일 없음: '$bad'"
    }
} finally {
    Remove-Item -Recurse -Force $dir
}
Write-Host "통과 $script:passed"
