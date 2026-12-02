#!/usr/bin/env bash
# 시연용 게시 전용. 배포 문서 실행·비밀 조회·화면 서비스 버킷 변경 권한은 사용하지 않는다.
set -euo pipefail
set +x
: "${AWS_REGION:?지역이 필요합니다}"
: "${AWS_ROLE_ARN_PUBLISH:?게시 역할 ARN이 필요합니다}"
: "${ECR_REPOSITORY:?이미지 저장소 이름이 필요합니다}"
: "${BUNDLES_BUCKET:?묶음 버킷이 필요합니다}"
: "${GITHUB_SHA:?커밋이 필요합니다}"
: "${GITHUB_REF:?실행 브랜치가 필요합니다}"
: "${GITHUB_RUN_ID:?실행 번호가 필요합니다}"
: "${GITHUB_WORKSPACE:?작업 폴더가 필요합니다}"
: "${RUNNER_TEMP:?임시 폴더가 필요합니다}"
[[ "$GITHUB_REF" == refs/heads/develop ]] || { echo 'develop에서만 게시할 수 있습니다' >&2; exit 2; }
[[ "$AWS_REGION" == ap-northeast-2 && "$ECR_REPOSITORY" == mk1-test-api ]] || { echo '시연 지역·저장소와 다릅니다' >&2; exit 2; }
[[ "$AWS_ROLE_ARN_PUBLISH" =~ ^arn:aws:iam::([0-9]{12}):role/mk1-test-publish$ ]] || { echo '게시 역할 형식이 다릅니다' >&2; exit 2; }
account="${BASH_REMATCH[1]}"
[[ "$BUNDLES_BUCKET" =~ ^mk1-test-[a-z0-9-]+$ && "$GITHUB_SHA" =~ ^[a-f0-9]{40}$ ]] || { echo '묶음 버킷·커밋 형식이 다릅니다' >&2; exit 2; }
[[ -d "$GITHUB_WORKSPACE/apps/web/build/client" ]] || { echo '화면 빌드 결과가 없습니다' >&2; exit 2; }
: "${ACTIONS_ID_TOKEN_REQUEST_URL:?OIDC 요청 주소가 없습니다}"
: "${ACTIONS_ID_TOKEN_REQUEST_TOKEN:?OIDC 요청 권한이 없습니다}"
umask 077
token_file=$(mktemp "$RUNNER_TEMP/publish-token.XXXXXX")
registry="${account}.dkr.ecr.${AWS_REGION}.amazonaws.com"
# Docker 인증 파일도 이 실행의 임시 폴더에만 둔다.
export DOCKER_CONFIG
DOCKER_CONFIG=$(mktemp -d "$RUNNER_TEMP/publish-docker.XXXXXX")
cleanup() {
  rm -f "$token_file" "$DOCKER_CONFIG/config.json"
  rmdir "$DOCKER_CONFIG" 2>/dev/null || true
}
trap cleanup EXIT
curl --fail --silent --show-error --retry 2 \
  -H "Authorization: bearer $ACTIONS_ID_TOKEN_REQUEST_TOKEN" \
  "${ACTIONS_ID_TOKEN_REQUEST_URL}&audience=sts.amazonaws.com" | jq -er '.value' > "$token_file"
credentials=$(aws sts assume-role-with-web-identity --role-arn "$AWS_ROLE_ARN_PUBLISH" \
  --role-session-name "publish-${GITHUB_RUN_ID}" --duration-seconds 900 \
  --web-identity-token "file://$token_file" --query Credentials --output json --region "$AWS_REGION")
AWS_ACCESS_KEY_ID=$(jq -er '.AccessKeyId' <<< "$credentials")
AWS_SECRET_ACCESS_KEY=$(jq -er '.SecretAccessKey' <<< "$credentials")
AWS_SESSION_TOKEN=$(jq -er '.SessionToken' <<< "$credentials")
for value in "$AWS_ACCESS_KEY_ID" "$AWS_SECRET_ACCESS_KEY" "$AWS_SESSION_TOKEN"; do printf '::add-mask::%s\n' "$value"; done
export AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY AWS_SESSION_TOKEN
unset credentials value
rm -f "$token_file"
aws ecr get-login-password --region "$AWS_REGION" | docker login --username AWS --password-stdin "$registry"
image="${registry}/${ECR_REPOSITORY}:${GITHUB_SHA}"
docker tag "mlaa-api:$GITHUB_SHA" "$image"
docker push "$image"
image_ref=$(docker image inspect --format '{{index .RepoDigests 0}}' "$image")
digest="${image_ref##*@}"
[[ "$digest" =~ ^sha256:[a-f0-9]{64}$ ]] || { echo '게시된 이미지 지문을 확인하지 못했습니다' >&2; exit 1; }
# 버킷을 비우거나 서비스 버킷을 바꾸지 않는다. 같은 커밋 경로에만 게시한다.
aws s3 cp "$GITHUB_WORKSPACE/apps/web/build/client/" "s3://$BUNDLES_BUCKET/web/$GITHUB_SHA/" --recursive --only-show-errors --region "$AWS_REGION"
jq -n --arg commit "$GITHUB_SHA" --arg image "$image_ref" --arg digest "$digest" \
  '{commit:$commit,image:$image,digest:$digest}' > "$RUNNER_TEMP/release.json"
aws s3 cp "$RUNNER_TEMP/release.json" "s3://$BUNDLES_BUCKET/web/$GITHUB_SHA/release.json" --only-show-errors --region "$AWS_REGION"
{
  printf '### 시연 게시 완료\n\n'
  printf -- '- 커밋: `%s`\n- 이미지 지문: `%s`\n' "$GITHUB_SHA" "$digest"
  printf -- '- 화면 묶음: `web/%s/`\n' "$GITHUB_SHA"
  printf -- '- 배포하지 않았습니다. 담당이 이 지문과 배포 변경 목록을 승인한 뒤 별도 배포 절차를 시작해야 합니다.\n'
} >> "$GITHUB_STEP_SUMMARY"
