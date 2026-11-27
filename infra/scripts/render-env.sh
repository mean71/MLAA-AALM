#!/usr/bin/env bash
# 본보기(스케치) — 서버 안에서 환경 파일을 만들어 컨테이너를 띄운다. 비밀은 메모리 파일에만, 명령 줄에 값이 없다.
# 서버 역할로 실행한다(서버 역할은 config/* 와 db-app-password 만 읽을 수 있다).
set -euo pipefail

ENV_NAME="${1:?사용법: render-env.sh <test|prod> <이미지 식별자>}"
IMAGE="${2:?이미지 식별자(다이제스트)}"
case "$ENV_NAME" in test|prod) ;; *) echo "환경 이름은 test 또는 prod" >&2; exit 2 ;; esac
REGION="ap-northeast-2"
OUT="/run/mlaa/api.env"            # 메모리 파일 시스템 — 디스크에 남지 않는다
mkdir -p /run/mlaa
umask 077

get() {  # get <종류 config|secret> <이름>
  aws ssm get-parameter --name "/mlaa/${ENV_NAME}/$1/$2" --with-decryption \
    --query Parameter.Value --output text --region "$REGION"
}

{
  echo "MK1_ENV=${ENV_NAME}"
  echo "SPRING_PROFILES_ACTIVE=${ENV_NAME}"
  echo "MLAA_AWS_ACCOUNT_ID=$(get config account-id)"
  echo "SPRING_DATASOURCE_URL=jdbc:postgresql://$(get config db-endpoint)"
  echo "SPRING_DATASOURCE_PASSWORD=$(get secret db-app-password)"
  if [ "$ENV_NAME" = "test" ]; then
    echo "MLAA_MAIL_ALLOWLIST=$(get config mail-allowlist)"
  fi
} > "$OUT"
chmod 600 "$OUT"

# --env-file이라 `ps`에 값이 보이지 않는다. 앱이 올라오면 파일을 지운다.
docker run -d --name mlaa-api --restart unless-stopped --env-file "$OUT" -p 127.0.0.1:8080:8080 "$IMAGE"
for _ in $(seq 1 60); do
  if curl -fsS http://127.0.0.1:8080/actuator/health >/dev/null 2>&1; then rm -f "$OUT"; echo "올라옴"; exit 0; fi
  sleep 2
done
echo "시동 확인 실패 — 컨테이너 로그를 본다(비밀은 로그에 없다)" >&2
exit 1
