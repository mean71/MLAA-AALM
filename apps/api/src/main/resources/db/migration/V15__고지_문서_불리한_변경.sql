-- 고지 문서 버전에 「이용자에게 불리한 변경」 표지 칸 하나를 더한다 — 게시할 때 서비스 관리자가 고르고, 가입자가 있으면 안내 기간(일반 7일 · 불리 30일)을 가른다.
-- 넓히기만 한다: 기본값이 있는 칸이라 옛 줄 · 직전 앱 판(칸을 모름)은 그대로 맞는다. 표는 추가만(앱 계정에 고치기 · 지우기 권한 없음)이라 게시한 뒤 바뀌지 않는다.
-- 한 파일 = 한 트랜잭션. V1 ~ V14는 고치지 않는다.
SET search_path = mlaa, public;

ALTER TABLE mlaa.legal_notice_version ADD COLUMN adverse boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN mlaa.legal_notice_version.adverse IS '고지 문서 불리한 변경 — 게시할 때 고름, 가입자가 있으면 안내 기간 30일(아니면 7일)';
