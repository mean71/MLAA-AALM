#!/usr/bin/env bash
# 서버 안에서 환경 파일을 만들어 컨테이너를 교체한다 — 배포 문서(mk1-<환경>-deploy)가 root로 실행한다.
# 비밀은 메모리 파일(/run)에만 잠깐 있고 명령 줄 · 출력에 값이 없다. 서버 역할은 config/* · db-app-password · auth-code-hash-key 만 읽는다.
# 교체: 지금 컨테이너를 멈춰 mlaa-api-prev 로 이름을 바꾸고 새 컨테이너를 같은 이름 · 포트로 띄운다.
#       시동 확인(/actuator/health)이 실패하면 새 컨테이너를 지우고 직전 컨테이너를 되살린다(끝 상태 = 배포 전과 같음).
# 로그는 CloudWatch 로그 그룹 /mlaa/<환경>/api 로 보낸다(awslogs).
#
# 셋째 인자(방식)가 bootstrap · bootstrap-resend 이면 교체하지 않고 첫 서비스 관리자 설치 명령을 한 번 돌린다:
#   지금 떠 있는 서버 컨테이너와 같은 이미지를 일회용 컨테이너(포트 없음 · 끝나면 지움)로 --mlaa.bootstrap.run=first-admin 설정과 함께 실행.
#   첫 관리자 이름 · 주소는 SSM bootstrap/name · bootstrap/email 에서 읽어 메모리 환경 파일로만 넘긴다(명령 줄 · 출력에 없음).
#   표준 출력에는 서버가 낸 「설치 결과」 줄만 옮긴다(링크 · 코드 · 주소 원문 없음 — 서버가 가린다). 전체 로그는 CloudWatch 로만.
#   종료 코드: 0 끝남 · 1 멈춤(바뀐 것 없음) 또는 서버가 뜨지 못함 · 2 메일을 보내지 못함(바뀐 것은 남음) · 3 설치를 시작하지 않음(준비 안 됨)
set -euo pipefail
set +x

MODE="${3:-deploy}"
case "$MODE" in
  deploy) ARG_FAIL=2; PRE_FAIL=1 ;;
  bootstrap|bootstrap-resend) ARG_FAIL=3; PRE_FAIL=3 ;;
  *) echo "방식은 deploy · bootstrap · bootstrap-resend" >&2; exit 2 ;;
esac
ENV_NAME="${1:?사용법: render-env.sh <test|prod> <이미지 식별자> [deploy|bootstrap|bootstrap-resend]}"
IMAGE="${2:?이미지 식별자(<저장소 주소>@sha256:…)}"
case "$ENV_NAME" in test|prod) ;; *) echo "환경 이름은 test 또는 prod" >&2; exit "$ARG_FAIL" ;; esac
[[ "$IMAGE" =~ ^[0-9]{12}\.dkr\.ecr\.[a-z0-9-]+\.amazonaws\.com/mk1-${ENV_NAME}-api@sha256:[a-f0-9]{64}$ ]] || { echo "이미지 식별자 형식이 다르다" >&2; exit "$ARG_FAIL"; }
REGION="ap-northeast-2"
NAME="mlaa-api"
PREV="mlaa-api-prev"
OUT="/run/mlaa/api.env"            # 메모리 파일 시스템 — 디스크에 남지 않는다
LOG_GROUP="/mlaa/${ENV_NAME}/api"
HEALTH_TRIES=90                    # 2초 간격 — 최대 3분
# 서버 ID — 로그 흐름 이름과 로그 줄의 서버 칸(service.node.name)에 넣는다. 서버가 두 대가 되어 같은 초에 떠도 흐름이 겹치지 않고, 한 그룹을 질의해도 어느 서버의 줄인지 안다
SERVER_ID="$(hostname -s 2>/dev/null | tr -cd 'A-Za-z0-9-')"
SERVER_ID="${SERVER_ID:-server}"
mkdir -p /run/mlaa
umask 077

if [ "$MODE" != "deploy" ]; then
  OUT="/run/mlaa/bootstrap.env"
  # 설치는 배포가 끝난 판에서만 — 변경 파일 · 환경 표지가 그 이미지와 맞아야 한다
  running="$(docker container inspect -f '{{.State.Running}} {{.Config.Image}}' "$NAME" 2>/dev/null || true)"
  [ "$running" = "true ${IMAGE}" ] || { echo "서버 컨테이너가 이 지문으로 떠 있지 않다 — 배포가 끝난 판에서만 설치한다" >&2; exit "$PRE_FAIL"; }
fi

get() {  # get <종류 config|secret> <이름> — 없거나 비면 멈춘다(빈 값으로 컨테이너를 띄우지 않는다)
  local v
  v="$(aws ssm get-parameter --name "/mlaa/${ENV_NAME}/$1/$2" --with-decryption \
    --query Parameter.Value --output text --region "$REGION")" || { echo "설정 값을 읽지 못했다: $1/$2" >&2; exit 1; }
  [ -n "$v" ] && [ "$v" != "None" ] || { echo "설정 값이 비어 있다: $1/$2" >&2; exit 1; }
  printf '%s' "$v"
}

get_optional_number() {  # get_optional_number <이름> — 설정 값이 없으면 빈 값(코드 기본값을 씀), 있으면 1~100000 숫자만. 다른 오류 · 숫자 아님은 멈춘다
  local v err
  err="$(mktemp)"
  if v="$(aws ssm get-parameter --name "/mlaa/${ENV_NAME}/config/$1" --query Parameter.Value --output text --region "$REGION" 2>"$err")"; then
    rm -f "$err"
  else
    if grep -q "ParameterNotFound" "$err"; then rm -f "$err"; return 0; fi
    rm -f "$err"; echo "설정 값을 읽지 못했다: config/$1" >&2; exit 1
  fi
  [[ "$v" =~ ^[0-9]{1,6}$ ]] && [ "$v" -ge 1 ] && [ "$v" -le 100000 ] || { echo "설정 값이 1~100000 숫자가 아니다: config/$1" >&2; exit 1; }
  printf '%s' "$v"
}

get_optional_word() {  # get_optional_word <이름> <허용 낱말…> — 설정 값이 없으면 빈 값, 있으면 허용 낱말과 정확히 같을 때만(대소문자 그대로). 다른 오류 · 허용 밖은 멈춘다
  local name="$1" v err w
  shift
  err="$(mktemp)"
  if v="$(aws ssm get-parameter --name "/mlaa/${ENV_NAME}/config/${name}" --query Parameter.Value --output text --region "$REGION" 2>"$err")"; then
    rm -f "$err"
  else
    if grep -q "ParameterNotFound" "$err"; then rm -f "$err"; return 0; fi
    rm -f "$err"; echo "설정 값을 읽지 못했다: config/${name}" >&2; exit 1
  fi
  for w in "$@"; do
    if [ "$v" = "$w" ]; then printf '%s' "$v"; return 0; fi
  done
  echo "설정 값이 허용 낱말($*)이 아니다: config/${name}" >&2; exit 1
}

# 값을 먼저 변수에 받는다 — 명령 치환 실패가 echo 뒤로 숨지 않게
account_id="$(get config account-id)" || exit "$PRE_FAIL"
db_endpoint="$(get config db-endpoint)" || exit "$PRE_FAIL"
db_password="$(get secret db-app-password)" || exit "$PRE_FAIL"
code_hash_key="$(get secret auth-code-hash-key)" || exit "$PRE_FAIL"
allowlist=""
if [ "$ENV_NAME" = "test" ]; then
  allowlist="$(get config mail-allowlist)" || exit "$PRE_FAIL"
  # 허용 목록을 끄는 것은 빈 값이 아니라 적어 둔 낱말 OFF로만 한다 — 실수로 빈 값과 일부러 끈 것을 가른다
  if [ "$allowlist" = "OFF" ]; then allowlist=""; echo "메일 허용 목록 끔(OFF) — 모든 주소로 보낸다" >&2; fi
fi
mail_config_set="$(get config mail-configuration-set)" || exit "$PRE_FAIL"
# 가입 인증번호 한도(설정 값 목록 S-86 · S-88) — 없으면 코드 기본값. 배포 없이 SSM 값만 바꾸고 서버를 다시 띄워 조정한다
signup_per_source="$(get_optional_number signup-sends-per-source)" || exit "$PRE_FAIL"
signup_per_account="$(get_optional_number signup-sends-per-account)" || exit "$PRE_FAIL"
# 에이전트 입구 켜기(설정 값 목록 S-87) — 낱말 true · false만, 없으면 꺼짐. 끄고 켜기는 SSM 값만 바꾸고 같은 지문으로 다시 띄운다
agent_entry="$(get_optional_word agent-mcp-enabled true false)" || exit "$PRE_FAIL"
[ -n "$agent_entry" ] || agent_entry="false"
# 문제 보고에 붙는 서비스 버전(설정 값 목록 S-93) — 이 배포의 이미지 지문 앞 12자. 배포 기록의 지문과 견주어 어느 출시에서 온 보고인지 가른다
service_version="${IMAGE##*@sha256:}"
service_version="${service_version:0:12}"
admin_name=""; admin_email=""
if [ "$MODE" != "deploy" ]; then
  # 담당이 넣는 개인 값 — 없으면 설치하지 않는다(서버도 빈 값이면 멈추지만 여기서 까닭을 먼저 알린다)
  admin_name="$(get bootstrap name)" || { echo "첫 서비스 관리자 이름(/mlaa/${ENV_NAME}/bootstrap/name)이 없다 — 담당이 값 넣기 스크립트로 넣는다" >&2; exit "$PRE_FAIL"; }
  admin_email="$(get bootstrap email)" || { echo "첫 서비스 관리자 주소(/mlaa/${ENV_NAME}/bootstrap/email)가 없다 — 담당이 값 넣기 스크립트로 넣는다" >&2; exit "$PRE_FAIL"; }
  case "${admin_name}${admin_email}" in *$'\n'*|*$'\r'*) echo "첫 관리자 값에 줄바꿈이 있다 — 다시 넣는다" >&2; exit "$PRE_FAIL" ;; esac
fi

{
  echo "MK1_ENV=${ENV_NAME}"
  echo "SPRING_PROFILES_ACTIVE=${ENV_NAME}"
  echo "MLAA_AWS_ACCOUNT_ID=${account_id}"
  echo "SPRING_DATASOURCE_URL=jdbc:postgresql://${db_endpoint}"
  echo "SPRING_DATASOURCE_PASSWORD=${db_password}"
  echo "MLAA_AUTH_CODE_HASH_KEY=${code_hash_key}"
  if [ "$ENV_NAME" = "test" ]; then echo "MLAA_MAIL_ALLOWLIST=${allowlist}"; fi
  echo "MLAA_MAIL_CONFIGURATION_SET=${mail_config_set}"
  if [ -n "$signup_per_source" ]; then echo "MLAA_SIGNUP_CODE_SENDS_PER_SOURCE=${signup_per_source}"; fi
  if [ -n "$signup_per_account" ]; then echo "MLAA_SIGNUP_CODE_SENDS_PER_ACCOUNT=${signup_per_account}"; fi
  echo "MLAA_AGENT_MCP_ENABLED=${agent_entry}"
  echo "MLAA_OPERATOR_REPORT_SERVICE_VERSION=${service_version}"
  echo "MLAA_SERVER_ID=${SERVER_ID}"
  if [ "$MODE" != "deploy" ]; then
    echo "MLAA_BOOTSTRAP_RUN=first-admin"
    if [ "$MODE" = "bootstrap-resend" ]; then echo "MLAA_BOOTSTRAP_RESEND=true"; else echo "MLAA_BOOTSTRAP_RESEND=false"; fi
    echo "MLAA_BOOTSTRAP_ADMIN_NAME=${admin_name}"
    echo "MLAA_BOOTSTRAP_ADMIN_EMAIL=${admin_email}"
  fi
} > "$OUT"
unset db_password code_hash_key allowlist admin_name admin_email
chmod 600 "$OUT"
trap 'rm -f "$OUT"' EXIT

if [ "$MODE" != "deploy" ]; then
  # 일회용 컨테이너 — 이미지는 떠 있는 서버와 같은 것이라 이미 받아 두었다. 포트를 열지 않고(명령 모드는 웹을 띄우지 않음) 끝나면 지운다
  RUN_OUT="/run/mlaa/bootstrap.out"
  trap 'rm -f "$OUT" "$RUN_OUT"' EXIT
  docker rm -f mlaa-bootstrap >/dev/null 2>&1 || true
  set +e
  docker run --rm --name mlaa-bootstrap --env-file "$OUT" \
    --log-driver awslogs --log-opt "awslogs-group=${LOG_GROUP}" --log-opt "awslogs-region=${REGION}" \
    --log-opt "awslogs-stream=bootstrap-${SERVER_ID}-$(date -u +%Y%m%dT%H%M%SZ)" "$IMAGE" > "$RUN_OUT" 2>&1
  code=$?
  set -e
  rm -f "$OUT"
  # 결과 줄만 옮긴다 — 로그 줄(링크 · 코드가 없더라도)은 출력에 싣지 않는다
  if grep -a '^설치 결과' "$RUN_OUT"; then exit "$code"; fi
  echo "설치 결과 줄이 없다(종료 코드 ${code}) — 서버가 뜨지 못했다. 전체 로그: CloudWatch ${LOG_GROUP} 의 bootstrap-… 흐름" >&2
  # 시동 검사가 막은 까닭(설정 이름만 — 값 없음)이 있으면 함께
  grep -aoE '환경 설정이 어긋나 서버를 띄우지 않는다[^"]*' "$RUN_OUT" | head -n 1 | sed 's/\\n/\n/g' >&2 || true
  grep -aE '^ - ' "$RUN_OUT" | head -n 20 >&2 || true
  if [ "$code" = 0 ]; then exit 1; fi
  exit "$code"
fi

# 이미지 받기 — 서버 역할로 이미지 저장소에 로그인(토큰은 root의 docker 설정에만)
registry="${IMAGE%%/*}"
aws ecr get-login-password --region "$REGION" | docker login --username AWS --password-stdin "$registry" >/dev/null
docker pull -q "$IMAGE" >/dev/null

exists() { docker container inspect "$1" >/dev/null 2>&1; }

# 지난 실패로 남은 직전 컨테이너가 있으면 그것이 「마지막으로 성공한 판」이다
if exists "$PREV"; then
  if exists "$NAME"; then docker rm -f "$NAME" >/dev/null; fi
  docker rename "$PREV" "$NAME"
fi
had_prev=0
if exists "$NAME"; then
  docker stop -t 30 "$NAME" >/dev/null
  docker rename "$NAME" "$PREV"
  had_prev=1
fi

restore() {
  echo "시동 확인 실패 — 새 컨테이너를 지우고 직전 컨테이너를 되살린다" >&2
  docker logs --tail 40 "$NAME" 2>&1 >&2 || true   # 앱 로그에는 비밀을 쓰지 않는다
  docker rm -f "$NAME" >/dev/null 2>&1 || true
  if [ "$had_prev" = 1 ]; then
    docker rename "$PREV" "$NAME"
    docker start "$NAME" >/dev/null
    echo "직전 컨테이너를 다시 띄웠다" >&2
  fi
  exit 1
}

# --env-file 이라 `ps`에 값이 보이지 않는다
docker run -d --name "$NAME" --restart unless-stopped --env-file "$OUT" -p 127.0.0.1:8080:8080 \
  --log-driver awslogs --log-opt "awslogs-group=${LOG_GROUP}" --log-opt "awslogs-region=${REGION}" \
  --log-opt "awslogs-stream=api-${SERVER_ID}-$(date -u +%Y%m%dT%H%M%SZ)" "$IMAGE" >/dev/null || restore

for _ in $(seq 1 "$HEALTH_TRIES"); do
  if curl -fsS http://127.0.0.1:8080/actuator/health 2>/dev/null | grep -q '"status":"UP"'; then
    rm -f "$OUT"
    if [ "$had_prev" = 1 ]; then docker rm -f "$PREV" >/dev/null; fi
    echo "올라옴: $IMAGE"
    exit 0
  fi
  if [ "$(docker container inspect -f '{{.State.Running}}' "$NAME" 2>/dev/null)" != "true" ]; then break; fi
  sleep 2
done
restore
