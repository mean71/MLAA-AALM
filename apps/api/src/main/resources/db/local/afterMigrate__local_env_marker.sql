-- 로컬 전용 — 로컬 프로필이 변경 파일을 적용한 뒤 DB 환경 표지를 ('local', 'local')로 한 번 넣는다.
-- 이미 줄이 있으면 그대로 둔다(다른 환경의 DB면 앱 시동의 표지 대조가 멈춘다). 배포 환경은 이 위치를 읽지 않는다.
INSERT INTO mlaa.env_marker (env, account_id) VALUES ('local', 'local') ON CONFLICT (one) DO NOTHING;
