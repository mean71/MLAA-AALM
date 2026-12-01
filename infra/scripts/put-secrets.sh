#!/usr/bin/env bash
# 비밀을 처음 한 번 만들어 SSM에 바로 쓴다. 값은 화면 · 로그 · 파일에 나오지 않는다.
# 담당이 담당 PC(Git Bash)에서 환경마다 한 번 실행한다. Claude는 실행하지 않고 값을 보지 않는다.
# 실행 전에 `aws sts get-caller-identity`로 계정이 그 환경 계정인지 확인한다. 프로필은 AWS_PROFILE 로 준다.
# 만드는 것: 비밀(SecureString) 넷 — DB 관리자 · 앱용 · 변경 파일용 비밀번호, 인증번호 해시 키
#           test만: 앞단 확인 헤더 값(config/origin-verify, String — 앞단 설정에 그대로 보이는 값이라 SecureString으로 둘 수 없다)
set -euo pipefail
set +x
export MSYS_NO_PATHCONV=1   # Git Bash가 /mlaa/… 를 Windows 경로로 바꾸지 않게

ENV_NAME="${1:?사용법: put-secrets.sh <test|prod>}"
case "$ENV_NAME" in test|prod) ;; *) echo "환경 이름은 test 또는 prod" >&2; exit 2 ;; esac
REGION="ap-northeast-2"
TAGS=("Key=mk1:project,Value=mlaa" "Key=mk1:env,Value=${ENV_NAME}" "Key=mk1:managed-by,Value=script")

# put_once <전체 이름> <형식 SecureString|String> <길이> — 이미 있으면 덮어쓰지 않는다(회전은 비밀 회전 절차로)
put_once() {
  local name="$1" type="$2" len="$3" value
  if aws ssm get-parameter --name "$name" --region "$REGION" >/dev/null 2>&1; then
    echo "있음 — 건너뜀: $name"
    return
  fi
  # 값은 변수에만 잠깐 있고 출력하지 않는다. 문자 집합은 DB · nginx 설정에 안전한 것만.
  value="$(LC_ALL=C tr -dc 'A-Za-z0-9' </dev/urandom | head -c "$len")"
  aws ssm put-parameter --name "$name" --type "$type" --value "$value" \
    --region "$REGION" --no-overwrite --tags "${TAGS[@]}" >/dev/null
  unset value
  echo "만듦: $name"
}

for name in db-master-password db-app-password db-migrator-password; do
  put_once "/mlaa/${ENV_NAME}/secret/${name}" SecureString 40
done
put_once "/mlaa/${ENV_NAME}/secret/auth-code-hash-key" SecureString 48

if [ "$ENV_NAME" = "test" ]; then
  put_once "/mlaa/test/config/origin-verify" String 40
else
  echo "건너뜀: prod의 앞단 확인 헤더 — 운영 앞단 길을 정한 뒤"
fi
