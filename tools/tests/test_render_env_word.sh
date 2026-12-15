#!/usr/bin/env bash
# 서버 환경 파일 스크립트의 낱말 설정 값 읽기(get_optional_word)를 본다 — 에이전트 입구 켜는 값.
# AWS에 닿지 않는다: aws 명령은 가짜 함수가 받는다. 실행: bash tools/tests/test_render_env_word.sh
set -euo pipefail
here="$(cd "$(dirname "$0")/../.." && pwd)"
src="$here/infra/scripts/render-env.sh"
# 함수 정의만 꺼내 읽는다(스크립트 본문은 서버에서만 돈다)
eval "$(sed -n '/^get_optional_word() {/,/^}/p' "$src")"
ENV_NAME=test; REGION=ap-northeast-2
FAKE_MODE=""; FAKE_VALUE=""
aws() {
  case "$FAKE_MODE" in
    missing) echo "An error occurred (ParameterNotFound) when calling the GetParameter operation" >&2; return 254 ;;
    denied) echo "An error occurred (AccessDeniedException)" >&2; return 254 ;;
    *) [ "$*" = "ssm get-parameter --name /mlaa/test/config/agent-mcp-enabled --query Parameter.Value --output text --region ap-northeast-2" ] || { echo "다른 호출: $*" >&2; return 9; }
       printf '%s\n' "$FAKE_VALUE" ;;
  esac
}
passed=0
expect() {  # expect <설명> <기대 종료 코드> <기대 출력>
  local out code
  set +e; out="$(get_optional_word agent-mcp-enabled true false 2>/dev/null)"; code=$?; set -e
  [ "$code" = "$2" ] && [ "$out" = "$3" ] || { echo "실패: $1 (종료 $code · 출력 '$out')" >&2; exit 1; }
  passed=$((passed + 1))
}
FAKE_MODE=missing; expect "값 없음 → 빈 값(꺼짐)" 0 ""
FAKE_MODE=ok; FAKE_VALUE=true; expect "true" 0 "true"
FAKE_VALUE=false; expect "false" 0 "false"
for bad in True TRUE on 1 yes "" " true"; do FAKE_VALUE="$bad"; expect "허용 밖 '$bad' → 멈춤" 1 ""; done
FAKE_MODE=denied; expect "읽기 오류 → 멈춤" 1 ""
grep -q '^  echo "MLAA_AGENT_MCP_ENABLED=${agent_entry}"$' "$src" || { echo "실패: 환경 파일에 켜기 줄이 없다" >&2; exit 1; }
grep -q '^\[ -n "\$agent_entry" \] || agent_entry="false"$' "$src" || { echo "실패: 값이 없을 때 false를 적지 않는다" >&2; exit 1; }
passed=$((passed + 2))
# 문제 보고의 서비스 버전 — 이미지 지문 앞 12자를 환경 파일에 적는다(본문과 같은 줄을 그대로 돌려 본다)
grep -q '^  echo "MLAA_OPERATOR_REPORT_SERVICE_VERSION=${service_version}"$' "$src" || { echo "실패: 환경 파일에 서비스 버전 줄이 없다" >&2; exit 1; }
IMAGE="000000000000.dkr.ecr.ap-northeast-2.amazonaws.com/mk1-test-api@sha256:0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
eval "$(grep -E '^service_version=' "$src")"
[ "$service_version" = "0123456789ab" ] || { echo "실패: 서비스 버전이 지문 앞 12자가 아니다('$service_version')" >&2; exit 1; }
passed=$((passed + 2))
echo "환경 파일 낱말 값 검사: 통과 ${passed}, 실패 0 (AWS 호출 없음)"
