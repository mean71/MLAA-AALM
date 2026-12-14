#!/usr/bin/env bash
# 서버 첫 준비 — 서버 안에서 root로 돈다(SSM 문서 mk1-<환경>-server-prep가 받아 실행). 다시 실행해도 같은 결과.
# 하는 일: ① 원본 호스트(origin.<공개 호스트>) 인증서를 Let's Encrypt에서 DNS 확인(하위 영역 기록)으로 받음
#         ② nginx: 443만 받고, 앞단이 붙이는 확인 헤더(X-Origin-Verify)가 맞을 때만 /api/ 와 OAuth 발견 경로 둘
#            (/.well-known/oauth-authorization-server · /.well-known/oauth-protected-resource)을 127.0.0.1:8080 으로 넘김. 그 밖은 404
#            앱에는 공개 호스트 이름과 https를 넘기고 확인 헤더는 지움
# 확인 헤더 값은 SSM config/origin-verify(앞단 설정에 그대로 보이는 값이라 String)에서 읽어 root만 읽는 설정 파일에 둔다. 출력하지 않는다.
# 인증서 갱신은 두지 않는다 — 시연 환경 수명(약 3주)이 인증서 수명(90일)보다 짧다. 오래 두는 환경이면 갱신 타이머를 더한다.
set -euo pipefail
set +x

ENV_NAME="${1:?사용법: server-prep.sh <test> <공개 호스트>}"
PUBLIC_HOST="${2:?공개 호스트 이름}"
[ "$ENV_NAME" = "test" ] || { echo "시연(test) 전용" >&2; exit 2; }
[[ "$PUBLIC_HOST" =~ ^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$ ]] || { echo "호스트 이름 형식이 아니다" >&2; exit 2; }
case "$PUBLIC_HOST" in kr.*) echo "운영 호스트(kr.…)다 — 멈춘다" >&2; exit 2 ;; esac
ORIGIN_HOST="origin.${PUBLIC_HOST}"
REGION="ap-northeast-2"
CONF="/etc/nginx/conf.d/mlaa-origin.conf"
LIVE="/etc/letsencrypt/live/${ORIGIN_HOST}"

verify="$(aws ssm get-parameter --name "/mlaa/${ENV_NAME}/config/origin-verify" --query Parameter.Value --output text --region "$REGION")"
[[ "$verify" =~ ^[A-Za-z0-9]{32,128}$ ]] || { echo "config/origin-verify 가 없거나 형식이 다르다(영문 · 숫자 32자 이상)" >&2; exit 1; }

# ① 인증서 — 30일 넘게 남았으면 그대로 둔다
if [ -f "${LIVE}/fullchain.pem" ] && openssl x509 -checkend $((30*24*3600)) -noout -in "${LIVE}/fullchain.pem" >/dev/null; then
  echo "인증서: 있음(30일 넘게 남음)"
else
  certbot certonly --dns-route53 -d "$ORIGIN_HOST" --non-interactive --agree-tos \
    --register-unsafely-without-email --preferred-challenges dns-01 --quiet
  echo "인증서: 받음"
fi

# SELinux가 강제 모드면 nginx가 로컬 포트로 넘길 수 있게 한다(Amazon Linux 2023 기본은 허용 모드)
if command -v getenforce >/dev/null && [ "$(getenforce)" = "Enforcing" ]; then
  setsebool -P httpd_can_network_connect 1
fi

# ② nginx 설정 — 새 파일을 만들어 검사한 뒤 바꿔 넣는다
umask 077
# 앱으로 넘기는 줄 — 세 location이 한 벌을 같이 쓴다(따로 고치다 어긋나지 않게)
to_app="$(cat <<EOF
        proxy_pass http://127.0.0.1:8080;
        proxy_set_header Host ${PUBLIC_HOST};
        proxy_set_header X-Forwarded-Host ${PUBLIC_HOST};
        proxy_set_header X-Forwarded-Proto https;
        proxy_set_header X-Forwarded-Port 443;
        proxy_set_header X-Forwarded-For \$mlaa_viewer_ip;
        proxy_set_header X-Origin-Verify "";
        proxy_read_timeout 60s;
EOF
)"
tmp="$(mktemp /etc/nginx/conf.d/.mlaa-origin.XXXXXX)"
trap 'rm -f "$tmp"' EXIT
cat > "$tmp" <<EOF
# 서버 첫 준비 스크립트가 만든다. 손으로 고치지 않는다.
# 연결한 사람의 주소 — 앞단(CloudFront)이 X-Forwarded-For의 맨 끝에 붙인 값. 보내는 쪽이 앞에 적은 값은 버린다.
# 서버는 이 한 값만 받는다(믿을 앞단 목록 — 설정 값 목록 S-89). 머리가 없으면 연결한 쪽 주소.
map \$http_x_forwarded_for \$mlaa_viewer_ip {
    default \$remote_addr;
    "~(?<mlaa_last>[^,\s]+)\s*\$" \$mlaa_last;
}

server {
    listen 443 ssl;
    server_name ${ORIGIN_HOST};
    ssl_certificate ${LIVE}/fullchain.pem;
    ssl_certificate_key ${LIVE}/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;
    client_max_body_size 10m;

    if (\$http_x_origin_verify != "${verify}") { return 403; }

    location /api/ {
${to_app}
    }
    # 바깥 에이전트 프로그램의 OAuth 발견(인가 서버 · 보호 자원 메타데이터) — 앞단도 이 둘만 서버로 보낸다
    location /.well-known/oauth-authorization-server {
${to_app}
    }
    location /.well-known/oauth-protected-resource {
${to_app}
    }
    location / { return 404; }
}
EOF
unset verify
chmod 600 "$tmp"
mv -f "$tmp" "$CONF"
trap - EXIT
nginx -t -q
systemctl enable --now nginx
systemctl reload nginx

# 확인 — 확인 헤더 없이 오면 403이어야 한다(앞단을 거치지 않은 요청은 막힘). 새 발견 경로도 같은 문을 지나는지 본다
for path in /api/v1/me /.well-known/oauth-authorization-server; do
  code="$(curl -sk -o /dev/null -w '%{http_code}' --resolve "${ORIGIN_HOST}:443:127.0.0.1" "https://${ORIGIN_HOST}${path}" || true)"
  [ "$code" = "403" ] || { echo "확인 헤더 없는 요청이 403이 아니다(${path} → $code)" >&2; exit 1; }
done
echo "nginx: 준비됨(확인 헤더 없는 요청 403 — /api/ · 발견 경로)"
