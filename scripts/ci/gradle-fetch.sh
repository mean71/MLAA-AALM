#!/usr/bin/env bash
# 원격 검사에서 Gradle 명령을 돌리고, 실패를 「환경」(패키지 저장소가 요청을 거부 · 연결 끊김)과 「코드」로 가른다
# 쓰는 법: bash scripts/ci/gradle-fetch.sh <fetch|run> -- <명령 ...>
# - fetch: 의존성 내려받기 단계. 「환경」 신호가 있을 때만 기다렸다 다시 한다(MLAA_CI_WAITS — 초, 빈칸으로 가름).
#          신호가 없으면(컴파일 오류 등) 다시 하지 않고 바로 실패한다
# - run:   빌드 · 시험 단계. 「환경」 신호가 있고 시험이 아직 시작되지 않았을 때만 다시 한다.
#          시험이 한 번이라도 시작됐으면 다시 하지 않는다(흔들리는 시험을 가리지 않게) — 실패의 종류만 표시한다
# 실패 알림의 제목과 실행 요약 한 줄로 종류를 보인다. 끝 값은 돌린 명령의 끝 값이다
set -uo pipefail

mode=${1:-}
case "$mode" in fetch | run) shift ;; *)
  echo "쓰는 법: gradle-fetch.sh <fetch|run> -- <명령 ...>" >&2
  exit 2
  ;;
esac
[ "${1:-}" = "--" ] && shift
[ "$#" -gt 0 ] || {
  echo "돌릴 명령이 없음" >&2
  exit 2
}

# 패키지 저장소가 요청을 거부하거나(429) 잠깐 못 받는(5xx) 응답 — Gradle이 찍는 글 그대로
refused='Received status code (429|5[0-9][0-9]) from server'
# 내려받기 단계에서만 더 보는 연결 실패 글(시험 단계에서는 시험이 낸 글과 섞일 수 있어 보지 않는다)
network='Too Many Requests|Connection reset|Connection timed out|Read timed out|connect timed out|Remote host terminated the handshake|Temporary failure in name resolution|UnknownHostException'

if [ "$mode" = fetch ]; then
  signal="$refused|$network"
  waits=${MLAA_CI_WAITS:-0 60 180 300}
else
  signal="$refused"
  waits=${MLAA_CI_WAITS:-0 60 180 300}
fi
# 시험 작업이 시작된 자국 — Gradle이 찍는 작업 머리 줄
test_started='^> Task :test( |$)'

log=$(mktemp)
trap 'rm -f "$log"' EXIT

summary() {
  [ -n "${GITHUB_STEP_SUMMARY:-}" ] && printf '%s\n' "$1" >> "$GITHUB_STEP_SUMMARY"
  return 0
}

tries=0
rc=0
for wait in $waits; do
  if [ "$wait" -gt 0 ]; then
    echo "::warning title=내려받기 다시 함::패키지 저장소가 요청을 거부함 — ${wait}초 뒤 다시 한다"
    sleep "$wait"
  fi
  tries=$((tries + 1))
  "$@" 2>&1 | tee "$log"
  rc=${PIPESTATUS[0]}
  [ "$rc" -eq 0 ] && exit 0
  if ! grep -Eq "$signal" "$log"; then
    echo "::error title=코드 — 고칠 것 있음::명령이 실패했고 패키지 저장소 · 연결 문제의 신호는 없다"
    summary "**코드 — 고칠 것 있음**: \`$*\` 실패(패키지 저장소 · 연결 문제의 신호 없음)"
    exit "$rc"
  fi
  # 시험이 시작된 뒤의 거부는 다시 하지 않는다 — 표시만 「환경」으로 한다
  if [ "$mode" = run ] && grep -Eq "$test_started" "$log"; then break; fi
done

echo "::error title=환경 — 검사 못 함(다시 돌리면 됨)::패키지 저장소가 요청을 거부하거나 연결이 끊겼다(${tries}번 해 봄). 코드가 검사된 것이 아니다"
summary "**환경 — 검사 못 함(다시 돌리면 됨)**: \`$*\` — 패키지 저장소가 요청을 거부하거나 연결이 끊김(${tries}번 해 봄)"
exit "$rc"
