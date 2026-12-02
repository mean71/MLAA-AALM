#!/usr/bin/env bash
# 서버 안에서 환경 파일을 만들어 컨테이너를 교체한다 — 배포 문서(mk1-<환경>-deploy)가 root로 실행한다.
# 비밀은 메모리 파일(/run)에만 잠깐 있고 명령 줄 · 출력에 값이 없다. 서버 역할은 config/* · db-app-password · auth-code-hash-key 만 읽는다.
# 교체: 지금 컨테이너를 멈춰 mlaa-api-prev 로 이름을 바꾸고 새 컨테이너를 같은 이름 · 포트로 띄운다.
#       시동 확인(/actuator/health)이 실패하면 새 컨테이너를 지우고 직전 컨테이너를 되살린다(끝 상태 = 배포 전과 같음).
# 로그는 CloudWatch 로그 그룹 /mlaa/<환경>/api 로 보낸다(awslogs).
set -euo pipefail
set +x

ENV_NAME="${1:?사용법: render-env.sh <test|prod> <이미지 식별자>}"
IMAGE="${2:?이미지 식별자(<저장소 주소>@sha256:…)}"
case "$ENV_NAME" in test|prod) ;; *) echo "환경 이름은 test 또는 prod" >&2; exit 2 ;; esac
[[ "$IMAGE" =~ ^[0-9]{12}\.dkr\.ecr\.[a-z0-9-]+\.amazonaws\.com/mk1-${ENV_NAME}-api@sha256:[a-f0-9]{64}$ ]] || { echo "이미지 식별자 형식이 다르다" >&2; exit 2; }
REGION="ap-northeast-2"
NAME="mlaa-api"
PREV="mlaa-api-prev"
OUT="/run/mlaa/api.env"            # 메모리 파일 시스템 — 디스크에 남지 않는다
LOG_GROUP="/mlaa/${ENV_NAME}/api"
HEALTH_TRIES=90                    # 2초 간격 — 최대 3분
mkdir -p /run/mlaa
umask 077

get() {  # get <종류 config|secret> <이름> — 없거나 비면 멈춘다(빈 값으로 컨테이너를 띄우지 않는다)
  local v
  v="$(aws ssm get-parameter --name "/mlaa/${ENV_NAME}/$1/$2" --with-decryption \
    --query Parameter.Value --output text --region "$REGION")" || { echo "설정 값을 읽지 못했다: $1/$2" >&2; exit 1; }
  [ -n "$v" ] && [ "$v" != "None" ] || { echo "설정 값이 비어 있다: $1/$2" >&2; exit 1; }
  printf '%s' "$v"
}

# 값을 먼저 변수에 받는다 — 명령 치환 실패가 echo 뒤로 숨지 않게
account_id="$(get config account-id)"
db_endpoint="$(get config db-endpoint)"
db_password="$(get secret db-app-password)"
code_hash_key="$(get secret auth-code-hash-key)"
allowlist=""
if [ "$ENV_NAME" = "test" ]; then
  allowlist="$(get config mail-allowlist)"
  # 허용 목록을 끄는 것은 빈 값이 아니라 적어 둔 낱말 OFF로만 한다 — 실수로 빈 값과 일부러 끈 것을 가른다
  if [ "$allowlist" = "OFF" ]; then allowlist=""; echo "메일 허용 목록 끔(OFF) — 모든 주소로 보낸다" >&2; fi
fi
mail_config_set="$(get config mail-configuration-set)"

{
  echo "MK1_ENV=${ENV_NAME}"
  echo "SPRING_PROFILES_ACTIVE=${ENV_NAME}"
  echo "MLAA_AWS_ACCOUNT_ID=${account_id}"
  echo "SPRING_DATASOURCE_URL=jdbc:postgresql://${db_endpoint}"
  echo "SPRING_DATASOURCE_PASSWORD=${db_password}"
  echo "MLAA_AUTH_CODE_HASH_KEY=${code_hash_key}"
  if [ "$ENV_NAME" = "test" ]; then echo "MLAA_MAIL_ALLOWLIST=${allowlist}"; fi
  echo "MLAA_MAIL_CONFIGURATION_SET=${mail_config_set}"
} > "$OUT"
unset db_password code_hash_key allowlist
chmod 600 "$OUT"
trap 'rm -f "$OUT"' EXIT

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
  --log-opt "awslogs-stream=api-$(date -u +%Y%m%dT%H%M%SZ)" "$IMAGE" >/dev/null || restore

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
