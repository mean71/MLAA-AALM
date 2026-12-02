-- 서비스 관리의 가입 문 — 열림으로 바꾸는 것도 다른 올리는 바꿈과 같게 본인 패스키 다시 확인과 사유만으로 한다.
-- 바꾸기 함수에서 공개 승인 인자(배포 버전 · 확인 줄)와 그 검사 · 기록 쓰기를 빼고, 마지막 바꿈 읽기는 운영 제어 바꿈 줄만 돌려준다.
-- 남는 기록은 운영 제어 바꿈 사건 한 줄(처리자 · 때 · 이전 값 → 새 값 · 사유 · 근거 할당 · 승인)이다.
-- 사건 종류의 값 목록 · 표 · 읽기 정책은 바꾸지 않는다(「공개 승인」 값은 남기고 쓰지 않음). 한 파일 = 한 트랜잭션. V1 ~ V13은 고치지 않는다.
SET search_path = mlaa, public;

DROP FUNCTION mlaa.service_control_change(uuid, text, text, text, text, uuid, text, text);
DROP FUNCTION mlaa.service_control_history(uuid, integer);

-- 오류의 상태 코드 — 앱이 까닭을 가른다: MLA01 권한(서비스 관리자 계정 · 서비스 범위 할당 · 올리는 바꿈의 승인) · MLA02 이전 값이 지금 값과 다름 · MLA03 값

-- ① 바꾸기 — 사건 한 줄과 지금 값을 한 처리로.
--    p_base: 화면이 본 지금 값(다르면 거부 — 그 사이 다른 바꿈). p_approval: 올리는 바꿈(닫힘 < 초대만 < 열림 · 상한 작음 < 큼)에 쓴 승인 —
--    승인의 결속 · 소비는 앱의 승인 처리가 같은 트랜잭션에서 하고, 함수는 올리는 바꿈에 승인이 빠졌으면 거부한다.
CREATE FUNCTION mlaa.service_control_change(
    p_op uuid, p_ctrl text, p_base text, p_value text, p_reason text, p_approval uuid,
    OUT o_event_id uuid, OUT o_at timestamptz)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = mlaa AS $f$
DECLARE
  prev_scope text := coalesce(current_setting('app.scope', true), '');
  v_grant uuid;
  v_ver integer;
  v_cur text;
  v_up boolean;
  rank_of constant jsonb := '{"닫힘": 0, "초대만": 1, "열림": 2}';
BEGIN
  PERFORM set_config('app.scope', 'service-control', true);
  SELECT g.id, r.cur_ver INTO v_grant, v_ver
  FROM mlaa.account a
  JOIN mlaa.account_link l ON l.org_id = a.org_id AND l.acc_id = a.id AND l.unlinked_at IS NULL
  JOIN mlaa.member m ON m.org_id = l.org_id AND m.id = l.mem_id AND m.left_at IS NULL AND m.held_at IS NULL
  JOIN mlaa.v_effective_grant g ON g.org_id = a.org_id AND g.subject_id = a.id AND g.scope_kind = '서비스'
  JOIN mlaa.access_role r ON r.id = g.role_id AND r.archived_at IS NULL
  JOIN mlaa.role_allowed_action ra ON ra.role_id = r.id AND ra.ver = r.cur_ver AND ra.action_id = 'P-OP-SERVICE-CONTROL'
  WHERE a.id = p_op AND a.org_id = '00000000-0000-7000-8000-0000000000f0'
    AND a.kind = '서비스 관리자' AND a.retired_at IS NULL
  ORDER BY g.at, g.id
  LIMIT 1;
  PERFORM set_config('app.scope', prev_scope, true);
  IF v_grant IS NULL THEN
    RAISE EXCEPTION '서비스 범위 할당이 공개 운영 제어를 허용하지 않습니다' USING ERRCODE = 'MLA01';
  END IF;

  IF p_ctrl IS NULL OR p_ctrl NOT IN ('가입 문', '하루 가입 상한', '인증번호 하루 상한') THEN
    RAISE EXCEPTION '이 함수로 바꾸지 않는 운영 제어입니다' USING ERRCODE = 'MLA03';
  END IF;
  IF p_reason IS NULL OR btrim(p_reason) = '' OR char_length(p_reason) > 2000 THEN
    RAISE EXCEPTION '사유를 적어 주세요' USING ERRCODE = 'MLA03';
  END IF;
  IF p_ctrl = '가입 문' THEN
    IF p_value IS NULL OR (rank_of ->> p_value) IS NULL THEN
      RAISE EXCEPTION '가입 문 값은 열림 · 초대만 · 닫힘입니다' USING ERRCODE = 'MLA03';
    END IF;
  ELSIF p_value IS NULL OR p_value !~ '^[0-9]{1,9}$' THEN
    RAISE EXCEPTION '상한은 0 이상의 수입니다' USING ERRCODE = 'MLA03';
  END IF;

  SELECT c.ctrl_value INTO v_cur FROM mlaa.service_control_current c WHERE c.ctrl = p_ctrl FOR UPDATE;
  IF v_cur IS NULL OR v_cur IS DISTINCT FROM p_base THEN
    RAISE EXCEPTION '그 사이 다른 바꿈이 있었습니다' USING ERRCODE = 'MLA02';
  END IF;
  IF v_cur = p_value THEN
    RAISE EXCEPTION '바뀐 것이 없습니다' USING ERRCODE = 'MLA03';
  END IF;
  -- 방향은 이전 값 → 새 값으로 센다(새 값만 보지 않음). 이전 값을 셀 수 없으면 올리는 쪽으로 본다
  IF p_ctrl = '가입 문' THEN
    v_up := (rank_of ->> v_cur) IS NULL OR (rank_of ->> p_value)::int > (rank_of ->> v_cur)::int;
  ELSE
    v_up := v_cur !~ '^[0-9]{1,18}$' OR p_value::bigint > v_cur::bigint;
  END IF;
  IF v_up AND p_approval IS NULL THEN
    RAISE EXCEPTION '올리는 바꿈은 본인 패스키 다시 확인이 필요합니다' USING ERRCODE = 'MLA01';
  END IF;

  o_at := clock_timestamp();
  o_event_id := gen_random_uuid();
  INSERT INTO mlaa.outside_event (id, kind, op_id, action_id, reason, at, ctrl, ctrl_prev, ctrl_value, basis)
  VALUES (o_event_id, '운영 제어 바꿈', p_op, 'P-OP-SERVICE-CONTROL', p_reason, o_at, p_ctrl, v_cur, p_value,
          '할당=' || v_grant || ';역할판=' || v_ver || ';승인=' || coalesce(p_approval::text, '없음'));
  UPDATE mlaa.service_control_current c
  SET ctrl_value = p_value, changed_event_id = o_event_id, changed_at = o_at
  WHERE c.ctrl = p_ctrl;
END
$f$;

-- ② 마지막 바꿈 읽기 — 운영 제어 바꿈 최근 p_limit 줄(1 ~ 100). 다른 종류의 사건은 읽지 않는다.
CREATE FUNCTION mlaa.service_control_history(p_op uuid, p_limit integer)
  RETURNS TABLE (id uuid, kind text, at timestamptz, op_id uuid, ctrl text, ctrl_prev text, ctrl_value text, reason text)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = mlaa AS $f$
#variable_conflict use_column
DECLARE
  prev_scope text := coalesce(current_setting('app.scope', true), '');
  v_grant uuid;
BEGIN
  PERFORM set_config('app.scope', 'service-control', true);
  SELECT g.id INTO v_grant
  FROM mlaa.account a
  JOIN mlaa.account_link l ON l.org_id = a.org_id AND l.acc_id = a.id AND l.unlinked_at IS NULL
  JOIN mlaa.member m ON m.org_id = l.org_id AND m.id = l.mem_id AND m.left_at IS NULL AND m.held_at IS NULL
  JOIN mlaa.v_effective_grant g ON g.org_id = a.org_id AND g.subject_id = a.id AND g.scope_kind = '서비스'
  JOIN mlaa.access_role r ON r.id = g.role_id AND r.archived_at IS NULL
  JOIN mlaa.role_allowed_action ra ON ra.role_id = r.id AND ra.ver = r.cur_ver AND ra.action_id = 'P-OP-SERVICE-CONTROL'
  WHERE a.id = p_op AND a.org_id = '00000000-0000-7000-8000-0000000000f0'
    AND a.kind = '서비스 관리자' AND a.retired_at IS NULL
  LIMIT 1;
  PERFORM set_config('app.scope', prev_scope, true);
  IF v_grant IS NULL THEN
    RAISE EXCEPTION '서비스 범위 할당이 공개 운영 제어를 허용하지 않습니다' USING ERRCODE = 'MLA01';
  END IF;
  RETURN QUERY
    SELECT e.id, e.kind, e.at, e.op_id, e.ctrl, e.ctrl_prev, e.ctrl_value, e.reason
    FROM mlaa.outside_event e WHERE e.kind = '운영 제어 바꿈'
    ORDER BY e.at DESC, e.id DESC LIMIT least(greatest(coalesce(p_limit, 20), 1), 100);
END
$f$;

-- 위생: 모두에게 준 실행 권한을 거두고 앱 역할만 실행한다(검색 경로는 함수에 고정)
REVOKE ALL ON FUNCTION mlaa.service_control_change(uuid, text, text, text, text, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION mlaa.service_control_history(uuid, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION mlaa.service_control_change(uuid, text, text, text, text, uuid) TO mlaa_app;
GRANT EXECUTE ON FUNCTION mlaa.service_control_history(uuid, integer) TO mlaa_app;
