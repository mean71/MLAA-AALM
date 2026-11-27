#!/usr/bin/env bash
# 본보기(스케치) — 비밀을 처음 한 번 만들어 SSM에 바로 쓴다. 값은 화면·로그·파일에 나오지 않는다.
# 담당이 담당 PC에서 환경마다 한 번 실행한다. Claude는 실행하지 않고 값을 보지 않는다.
# 실행 전에 `aws sts get-caller-identity`로 계정이 그 환경 계정인지 확인한다.
set -euo pipefail

ENV_NAME="${1:?사용법: put-secrets.sh <test|prod>}"
case "$ENV_NAME" in test|prod) ;; *) echo "환경 이름은 test 또는 prod" >&2; exit 2 ;; esac
REGION="ap-northeast-2"
PREFIX="/mlaa/${ENV_NAME}/secret"

# 이미 있으면 덮어쓰지 않는다 — 회전은 비밀 회전 절차로(이 스크립트는 처음 한 번만)
names=(db-master-password db-app-password db-migrator-password origin-verify)

for name in "${names[@]}"; do
  if aws ssm get-parameter --name "${PREFIX}/${name}" --region "$REGION" >/dev/null 2>&1; then
    echo "있음 — 건너뜀: ${PREFIX}/${name}"
    continue
  fi
  # 값은 변수에만 잠깐 있고 출력하지 않는다. 문자 집합은 DB·nginx 설정에 안전한 것만.
  value="$(LC_ALL=C tr -dc 'A-Za-z0-9' </dev/urandom | head -c 40)"
  aws ssm put-parameter --name "${PREFIX}/${name}" --type SecureString --value "$value" \
    --region "$REGION" --no-overwrite \n    --tags "Key=mk1:project,Value=mlaa" "Key=mk1:env,Value=${ENV_NAME}" "Key=mk1:managed-by,Value=script" >/dev/null
  unset value
  echo "만듦: ${PREFIX}/${name}"
done
