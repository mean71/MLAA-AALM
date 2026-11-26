-- DB 역할(이전 파일이 아님 — 클러스터에 한 번, 비밀번호 · 로그인 설정은 환경마다 따로)
-- mlaa_migrator: 테이블 주인 — 이전(구조 변경 · 기준 자료)만 / mlaa_app: 앱 서버 — 행 단위 격리 대상, DELETE 권한 없음 / mlaa_maintenance: 영구 삭제 서버 처리(물결 1에서 묘비 범위 권한 — hand-wave1.sql) · 파기(물결 3)
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'mlaa_migrator') THEN CREATE ROLE mlaa_migrator NOLOGIN; END IF;
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'mlaa_app') THEN CREATE ROLE mlaa_app NOLOGIN; END IF;
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'mlaa_maintenance') THEN CREATE ROLE mlaa_maintenance NOLOGIN; END IF;
END $$;
-- 이전 파일(V1~)은 반드시 mlaa_migrator로 넣는다. 슈퍼유저로 넣으면 표 · 함수의 주인이 슈퍼유저가 되어 행 단위 격리(FORCE)와 SECURITY DEFINER 함수가 운영과 다르게 돈다.
-- DB마다 한 번: GRANT CREATE ON DATABASE <DB 이름> TO mlaa_migrator;  (스키마 mlaa를 이 역할이 만든다 — DB 이름은 환경마다 달라 여기 적지 않는다)
-- 접속 계정은 셋으로 가른다(로그인 · 비밀번호는 환경마다 비밀 저장소에서 — 여기 적지 않는다):
--   변경 파일용 = mlaa_migrator(Flyway만 이 계정으로 접속. 이력 표 flyway_schema_history도 스키마 mlaa에 두어 이 역할이 주인)
--   앱용 = mlaa_app(서버의 요청 처리 — 표 주인이 아니고 행 단위 격리를 받는다. 관리자 계정이나 변경 파일용 계정으로 앱을 띄우지 않는다)
--   서버 일괄 처리용 = mlaa_maintenance(영구 삭제 등 — 조직마다 맥락을 걸어 처리)
-- 시험 컨테이너도 같은 셋으로 접속한다. 관리자 계정 하나로 접속하면 행 단위 격리를 건너뛰어 시험이 운영과 달라진다.
