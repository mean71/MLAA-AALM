#!/usr/bin/env bash
# gradle-fetch.sh의 시험 — 가짜 빌드 명령으로 내려받기 · 빌드 단계의 경우들을 본다
# 쓰는 법: bash scripts/ci/gradle-fetch-test.sh  (끝 값 0 = 모두 통과)
set -uo pipefail
here=$(cd "$(dirname "$0")" && pwd)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
export MLAA_CI_WAITS="0 0 0"
fail=0

# 가짜 명령: 부른 횟수를 세고, 적힌 횟수까지는 주어진 글을 찍고 실패한다
cat > "$work/fake.sh" <<'F'
#!/usr/bin/env bash
count_file=$1 fail_until=$2 text=$3
n=$(($(cat "$count_file" 2>/dev/null || echo 0) + 1))
echo "$n" > "$count_file"
if [ "$n" -le "$fail_until" ]; then
  echo "$text"
  exit 1
fi
echo "BUILD SUCCESSFUL"
F

check() {
  name=$1 mode=$2 fail_until=$3 text=$4 want_rc=$5 want_calls=$6 want_title=$7
  rm -f "$work/count" "$work/summary"
  out=$(GITHUB_STEP_SUMMARY="$work/summary" bash "$here/gradle-fetch.sh" "$mode" -- bash "$work/fake.sh" "$work/count" "$fail_until" "$text" 2>&1)
  rc=$?
  calls=$(cat "$work/count")
  ok=1
  [ "$rc" -eq "$want_rc" ] || ok=0
  [ "$calls" -eq "$want_calls" ] || ok=0
  if [ -n "$want_title" ]; then
    printf '%s' "$out" | grep -q "::error title=$want_title" || ok=0
    grep -q "$want_title" "$work/summary" 2>/dev/null || ok=0
  else
    printf '%s' "$out" | grep -q "::error" && ok=0
  fi
  if [ "$ok" -eq 1 ]; then
    echo "통과 — $name"
  else
    echo "실패 — $name (끝 값 $rc · 부른 횟수 $calls)"
    printf '%s\n' "$out"
    fail=1
  fi
}

refused="> Received status code 429 from server: Too Many Requests"
compile="error: cannot find symbol"
started_refused=$(printf '> Task :test FAILED\n%s' "$refused")
check "내려받기: 한 번에 성공" fetch 0 "" 0 1 ""
check "내려받기: 거부 두 번 뒤 성공" fetch 2 "$refused" 0 3 ""
check "내려받기: 거부만 계속 — 환경" fetch 9 "$refused" 1 3 "환경"
check "내려받기: 컴파일 오류 — 다시 하지 않고 코드" fetch 9 "$compile" 1 1 "코드"
check "내려받기: 연결 시간 초과 — 환경" fetch 9 "Read timed out" 1 3 "환경"
check "내려받기: 없는 판(404) — 코드" fetch 9 "Could not find org.example:lib:9.9.9." 1 1 "코드"
check "빌드: 시험 실패 — 다시 하지 않고 코드" run 9 "3 tests completed, 1 failed" 1 1 "코드"
check "빌드: 시험 시작 전의 거부 — 다시 해서 성공" run 1 "$refused" 0 2 ""
check "빌드: 시험 시작 전의 거부만 계속 — 환경" run 9 "$refused" 1 3 "환경"
check "빌드: 시험이 시작된 뒤의 거부 — 다시 하지 않고 환경" run 9 "$started_refused" 1 1 "환경"
check "빌드: 시험 글의 연결 실패는 환경으로 보지 않음" run 9 "java.net.SocketTimeoutException: Read timed out" 1 1 "코드"

out=$(bash "$here/gradle-fetch.sh" 2>&1)
[ $? -eq 2 ] && echo "통과 — 쓰는 법이 틀리면 끝 값 2" || {
  echo "실패 — 쓰는 법 검사"
  fail=1
}
exit "$fail"
