-- 로컬 전용 — 로컬 프로필이 변경 파일을 적용한 뒤 돈다. 배포 환경은 이 위치를 읽지 않는다.
-- ① DB 환경 표지를 ('local', 'local')로 한 번 넣는다. 이미 줄이 있으면 그대로 둔다(다른 환경의 DB면 앱 시동의 표지 대조가 멈춘다).
INSERT INTO mlaa.env_marker (env, account_id) VALUES ('local', 'local') ON CONFLICT (one) DO NOTHING;
-- ② 하루 가입 상한이 아직 제품 기본값(기준 자료가 넣은 사건 그대로)이면 로컬에서만 200으로 넉넉히 둔다 — 시연과 시험이 같은 한도를 나눠 쓰다 막히지 않게.
--    누가 한 번이라도 바꿨으면(지금 값의 사건이 기본값 사건이 아니면) 건드리지 않는다. 표지가 local인 DB에서만.
WITH changed AS (
  INSERT INTO mlaa.outside_event (id, kind, at, reason, ctrl, ctrl_prev, ctrl_value)
  SELECT gen_random_uuid(), '운영 제어 바꿈', clock_timestamp(), '로컬 기본값', '하루 가입 상한', c.ctrl_value, '200'
  FROM mlaa.service_control_current c
  WHERE c.ctrl = '하루 가입 상한' AND c.changed_event_id = '00000000-0000-7000-8000-0000000000e2'
    AND EXISTS (SELECT 1 FROM mlaa.env_marker WHERE env = 'local')
  RETURNING id, at
)
UPDATE mlaa.service_control_current c
SET ctrl_value = '200', changed_event_id = changed.id, changed_at = changed.at
FROM changed WHERE c.ctrl = '하루 가입 상한';
-- ③ 인증번호 하루 상한도 같은 방식으로 — 아직 제품 기본값이면 로컬에서만 1000으로(하루 가입 상한 200의 다섯 배).
WITH changed AS (
  INSERT INTO mlaa.outside_event (id, kind, at, reason, ctrl, ctrl_prev, ctrl_value)
  SELECT gen_random_uuid(), '운영 제어 바꿈', clock_timestamp(), '로컬 기본값', '인증번호 하루 상한', c.ctrl_value, '1000'
  FROM mlaa.service_control_current c
  WHERE c.ctrl = '인증번호 하루 상한' AND c.changed_event_id = '00000000-0000-7000-8000-0000000000e3'
    AND EXISTS (SELECT 1 FROM mlaa.env_marker WHERE env = 'local')
  RETURNING id, at
)
UPDATE mlaa.service_control_current c
SET ctrl_value = '1000', changed_event_id = changed.id, changed_at = changed.at
FROM changed WHERE c.ctrl = '인증번호 하루 상한';
