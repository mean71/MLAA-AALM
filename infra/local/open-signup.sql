-- 로컬 전용 — 가입 문을 연다(제품 기본값은 닫힘). local-demo.ps1 open-signup이 개발용 DB 컨테이너의 관리자 계정으로 돌린다.
-- DB 환경 표지가 local이 아니면 아무것도 바꾸지 않고 멈춘다. 운영 제어 사건 한 줄과 지금 값을 같은 트랜잭션에 쓴다.
-- 공개 가입은 공개 승인 기록이 있을 때만 받으므로, 로컬 개발용 공개 승인 기록이 없으면 한 줄 남긴다(관문 확인 없이 — 로컬 전용).
BEGIN;
DO $do$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM mlaa.env_marker WHERE env = 'local') THEN
    RAISE EXCEPTION '로컬 DB가 아닙니다(환경 표지가 local이 아님) — 가입 문을 열지 않습니다';
  END IF;
END $do$;
INSERT INTO mlaa.outside_event (id, kind, at, reason, ctrl, ctrl_prev, ctrl_value)
SELECT gen_random_uuid(), '운영 제어 바꿈', clock_timestamp(), '로컬 개발 — 가입 문 열기', '가입 문',
       (SELECT ctrl_value FROM mlaa.service_control_current WHERE ctrl = '가입 문'), '열림';
INSERT INTO mlaa.service_control_current (ctrl, ctrl_value, changed_event_id, changed_at)
SELECT '가입 문', '열림', id, at FROM mlaa.outside_event
WHERE kind = '운영 제어 바꿈' AND ctrl = '가입 문' ORDER BY at DESC LIMIT 1
ON CONFLICT (ctrl) DO UPDATE SET ctrl_value = excluded.ctrl_value,
  changed_event_id = excluded.changed_event_id, changed_at = excluded.changed_at;
INSERT INTO mlaa.outside_event (id, kind, at, reason, env, deploy_ver, gate_ref)
SELECT gen_random_uuid(), '공개 승인', clock_timestamp(), '로컬 개발 — 가입 문 열기', 'local', '로컬 개발', '로컬 개발 — 관문 확인 없음'
WHERE NOT EXISTS (SELECT 1 FROM mlaa.outside_event WHERE kind = '공개 승인');
COMMIT;
