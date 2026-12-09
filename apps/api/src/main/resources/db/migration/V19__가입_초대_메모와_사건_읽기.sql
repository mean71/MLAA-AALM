-- 가입 초대 — 받는 사람 메모 칸 하나와, 초대의 발급 · 회수 사건을 읽는 함수 하나.
-- 메모는 선택 칸이다. 사람 이름이 들 수 있어 초대 줄과 같은 기간 보존하고 함께 파기한다.
-- 앱 DB 계정은 조직 밖 사건 표를 직접 읽지 않는다 — 초대 목록의 「만든 때 · 회수 이유」는 이 함수로만 읽는다(표 권한은 그대로).
-- 함수는 넘겨받은 계정이 서비스 관리자 계정이고 그 계정의 서비스 범위 할당이 「가입 초대 발급 · 회수」를 허용하는지 표에서 다시 읽어 확인한다.
-- 넓히기만 한다(빈 값이 되는 새 칸 · 새 함수) — 직전 앱 판은 이 칸을 읽지도 쓰지도 않는다. 한 파일 = 한 트랜잭션. 앞 번호 파일은 고치지 않는다.
SET search_path = mlaa, public;

ALTER TABLE mlaa.signup_invitation ADD COLUMN memo text CHECK (char_length(memo) <= 500);
COMMENT ON COLUMN mlaa.signup_invitation.memo IS '받는 사람 메모 [DI-1410] · 개인정보';

-- 초대 사건 읽기 — 넘겨받은 초대들의 「가입 초대 발급 · 가입 초대 회수」 사건만(대상 · 종류 · 시각 · 이유). 다른 종류의 사건은 읽지 않는다.
-- 오류의 상태 코드: MLA01 권한(서비스 관리자 계정 · 서비스 범위 할당)
CREATE FUNCTION mlaa.signup_invitation_events(p_op uuid, p_ids uuid[])
  RETURNS TABLE (target uuid, kind text, at timestamptz, reason text)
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
  JOIN mlaa.role_allowed_action ra ON ra.role_id = r.id AND ra.ver = r.cur_ver AND ra.action_id = 'P-OP-INVITE'
  WHERE a.id = p_op AND a.org_id = '00000000-0000-7000-8000-0000000000f0'
    AND a.kind = '서비스 관리자' AND a.retired_at IS NULL
  LIMIT 1;
  PERFORM set_config('app.scope', prev_scope, true);
  IF v_grant IS NULL THEN
    RAISE EXCEPTION '서비스 범위 할당이 가입 초대 발급 · 회수를 허용하지 않습니다' USING ERRCODE = 'MLA01';
  END IF;
  RETURN QUERY
    SELECT e.target, e.kind, e.at, e.reason
    FROM mlaa.outside_event e
    WHERE e.kind IN ('가입 초대 발급', '가입 초대 회수')
      AND e.target = ANY (coalesce(p_ids, ARRAY[]::uuid[]));
END
$f$;

-- 위생: 모두에게 준 실행 권한을 거두고 앱 역할만 실행한다(검색 경로는 함수에 고정)
REVOKE ALL ON FUNCTION mlaa.signup_invitation_events(uuid, uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION mlaa.signup_invitation_events(uuid, uuid[]) TO mlaa_app;
