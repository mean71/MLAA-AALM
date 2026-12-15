-- 제품 안 문제 보고 — 로그인한 사용자가 보낸 문의가 쌓이는 표 하나와, 서비스 관리자가 그 접수 목록을 읽고 처리 상태를 바꾸는 함수 셋.
-- 문의 줄은 보낸 사람의 조직 것이다(조직 격리 그대로) — 앱 DB 계정은 자기 조직 맥락에서 넣기만 한다.
-- 서비스 관리자는 조직을 가로질러 읽으므로 앱 계정이 표를 직접 읽지 않고 함수로만 닿는다. 함수는 넘겨받은 계정이 서비스 관리자 계정이고
-- 그 계정의 서비스 범위 할당이 「문의 접수 · 처리 상태 · 답변」을 허용하는지 표에서 다시 읽어 확인한 뒤, 함수 안에서만 거는 범위 표지로 읽는다.
-- 조직의 기획 내용은 읽지 않는다 — 문의 줄과 보낸 사람의 표시 이름뿐이다.
-- 접수 함수가 다루는 종류는 「일반 문의」(문제 보고)와 「개선 의견」 둘이다 — 개인정보 요청 · 조직 폐쇄 종류는 그 처리와 함께 연다.
-- 넓히기만 한다(새 표 · 새 함수 · 새 읽기 정책) — 직전 앱 판은 이 표를 읽지도 쓰지도 않는다. 한 파일 = 한 트랜잭션. 앞 번호 파일은 고치지 않는다.
SET search_path = mlaa, public;

-- LE-45 문제 보고 — 조직 경계: 조직 · 생애: 접수됨 → 확인 중 → 답함 → 닫힘
CREATE TABLE mlaa.problem_report (
    org_id uuid NOT NULL,
    id uuid NOT NULL,
    reporter_id uuid,
    text text CHECK (char_length(text) <= 20000),
    svc_ver text NOT NULL CHECK (char_length(svc_ver) <= 500),
    web_ver text CHECK (char_length(web_ver) <= 500),
    browser text CHECK (char_length(browser) <= 500),
    region text CHECK (char_length(region) <= 500),
    status text NOT NULL CHECK (status IN ('접수됨', '확인 중', '답함', '닫힘')),
    answer text CHECK (char_length(answer) <= 20000),
    title text CHECK (char_length(title) <= 500),
    at timestamptz NOT NULL,
    answered_at timestamptz,
    kind text NOT NULL CHECK (kind IN ('일반 문의', '개선 의견', '개인정보 열람', '정정', '삭제', '처리 정지', '동의 철회', '탈퇴', '조직 폐쇄', '이의제기', '연령 확인 조치')),
    appeal_of_id uuid,
    result text CHECK (result IN ('처리함', '일부 처리', '거절')),
    result_reason text CHECK (char_length(result_reason) <= 20000),
    result_at timestamptz,
    contact text CHECK (char_length(contact) <= 254 AND position('@' in contact) > 1),
    result_file_id uuid,
    retain_rule text CHECK (char_length(retain_rule) <= 500),
    retain_until timestamptz,
    channel text NOT NULL CHECK (channel IN ('계정', '외부 문의 주소', '서비스 관리자 인지')),
    subject_mem_id uuid NOT NULL,
    verified_at timestamptz,
    close_cancelled_at timestamptz,
    erased_at timestamptz,
    close_grace integer CHECK (close_grace >= 0),
    CONSTRAINT pk_problem_report PRIMARY KEY (id),
    CONSTRAINT uq_problem_report__org_key UNIQUE (org_id, id),
    CONSTRAINT ck_problem_report__content_until_erased CHECK (erased_at IS NOT NULL OR (title IS NOT NULL AND text IS NOT NULL)),
    CONSTRAINT ck_problem_report__reason_required CHECK (result IS NULL OR result = '처리함' OR result_reason IS NOT NULL)
);
COMMENT ON TABLE mlaa.problem_report IS '문제 보고 — 사용자가 보낸 문의와 서비스 관리자의 접수 · 응답';
COMMENT ON COLUMN mlaa.problem_report.org_id IS '조직(경계 칸 — 보낸 사람의 조직, [방침 4])';
COMMENT ON COLUMN mlaa.problem_report.id IS '보고 ID [DI-292]';
COMMENT ON COLUMN mlaa.problem_report.reporter_id IS '보고한 계정 [DI-293]';
COMMENT ON COLUMN mlaa.problem_report.text IS '문의 내용 [DI-294] · 개인정보';
COMMENT ON COLUMN mlaa.problem_report.svc_ver IS '서비스 버전 [DI-295]';
COMMENT ON COLUMN mlaa.problem_report.web_ver IS '화면 버전 [DI-296]';
COMMENT ON COLUMN mlaa.problem_report.browser IS '브라우저 [DI-297]';
COMMENT ON COLUMN mlaa.problem_report.region IS '지역 [DI-298]';
COMMENT ON COLUMN mlaa.problem_report.status IS '접수 · 응답 상태 [DI-300]';
COMMENT ON COLUMN mlaa.problem_report.answer IS '답 [DI-301]';
COMMENT ON COLUMN mlaa.problem_report.title IS '문의 제목 [DI-1161] · 개인정보';
COMMENT ON COLUMN mlaa.problem_report.at IS '작성 시각 [DI-1162]';
COMMENT ON COLUMN mlaa.problem_report.answered_at IS '답변 시각 [DI-1163]';
COMMENT ON COLUMN mlaa.problem_report.kind IS '문의 종류 [DI-1180]';
COMMENT ON COLUMN mlaa.problem_report.appeal_of_id IS '이의제기의 원 요청 [DI-1181]';
COMMENT ON COLUMN mlaa.problem_report.result IS '처리 결과 [DI-1182]';
COMMENT ON COLUMN mlaa.problem_report.result_reason IS '결과 사유 [DI-1183]';
COMMENT ON COLUMN mlaa.problem_report.result_at IS '결과 시각 [DI-1184]';
COMMENT ON COLUMN mlaa.problem_report.contact IS '결과 통지 연락처 [DI-1185] · 개인정보';
COMMENT ON COLUMN mlaa.problem_report.result_file_id IS '열람 결과 파일 [DI-1196]';
COMMENT ON COLUMN mlaa.problem_report.retain_rule IS '보존 예외 항목 [DI-1197]';
COMMENT ON COLUMN mlaa.problem_report.retain_until IS '보존 기한 [DI-1198]';
COMMENT ON COLUMN mlaa.problem_report.channel IS '접수 경로 [DI-1205]';
COMMENT ON COLUMN mlaa.problem_report.subject_mem_id IS '대상 구성원 [DI-1206]';
COMMENT ON COLUMN mlaa.problem_report.verified_at IS '본인 확인 시각 [DI-1207]';
COMMENT ON COLUMN mlaa.problem_report.close_cancelled_at IS '폐쇄 요청 취소 시각 [DI-1208]';
COMMENT ON COLUMN mlaa.problem_report.erased_at IS '내용 파기 시각 [DI-1288]';
COMMENT ON COLUMN mlaa.problem_report.close_grace IS '폐쇄 유예 값 [DI-1307]';
COMMENT ON CONSTRAINT ck_problem_report__reason_required ON mlaa.problem_report IS 'INV-196';

ALTER TABLE mlaa.problem_report ADD CONSTRAINT fk_problem_report__organization FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);
ALTER TABLE mlaa.problem_report ADD CONSTRAINT fk_problem_report__reporter_id FOREIGN KEY (org_id, reporter_id) REFERENCES mlaa.account (org_id, id);
ALTER TABLE mlaa.problem_report ADD CONSTRAINT fk_problem_report__subject_mem_id FOREIGN KEY (org_id, subject_mem_id) REFERENCES mlaa.member (org_id, id);
ALTER TABLE mlaa.problem_report ADD CONSTRAINT fk_problem_report__appeal_of_id FOREIGN KEY (org_id, appeal_of_id) REFERENCES mlaa.problem_report (org_id, id);
ALTER TABLE mlaa.problem_report ADD CONSTRAINT fk_problem_report__result_file_id FOREIGN KEY (org_id, result_file_id) REFERENCES mlaa.file_object (org_id, id);

CREATE INDEX ix_problem_report__reporter ON mlaa.problem_report (org_id, reporter_id);
CREATE INDEX ix_problem_report__status ON mlaa.problem_report (status, at);
CREATE INDEX ix_problem_report__subject_member ON mlaa.problem_report (org_id, subject_mem_id);

GRANT SELECT, INSERT ON mlaa.problem_report TO mlaa_app;
GRANT SELECT ON mlaa.problem_report TO mlaa_maintenance;
ALTER TABLE mlaa.problem_report ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.problem_report FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.problem_report FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);

-- 함수 주인(변경 파일용 계정)도 격리 강제 아래에 있다. 함수 안에서만 거는 범위 표지(app.scope = report-handle)에 묶인 정책을
-- 문의 줄(읽기 · 상태 바꾸기)과 보낸 사람의 구성원 줄(이름 읽기)에만 둔다. 앱 · 일괄 처리 계정에는 이 정책이 없다(같은 표지를 걸어도 0줄).
CREATE POLICY p_report_handle_read ON mlaa.problem_report FOR SELECT TO mlaa_migrator
  USING (current_setting('app.scope', true) = 'report-handle');
CREATE POLICY p_report_handle_update ON mlaa.problem_report FOR UPDATE TO mlaa_migrator
  USING (current_setting('app.scope', true) = 'report-handle')
  WITH CHECK (current_setting('app.scope', true) = 'report-handle');
CREATE POLICY p_report_handle ON mlaa.member FOR SELECT TO mlaa_migrator
  USING (current_setting('app.scope', true) = 'report-handle');

-- 권한 확인 — 넘겨받은 계정이 서비스 관리자 계정이고 서비스 범위 할당이 「문의 접수 · 처리 상태 · 답변」을 허용하는가.
-- 오류의 상태 코드: MLA01 권한(서비스 관리자 계정 · 서비스 범위 할당)
CREATE FUNCTION mlaa.problem_report_handler_check(p_op uuid)
  RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = mlaa AS $f$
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
  JOIN mlaa.role_allowed_action ra ON ra.role_id = r.id AND ra.ver = r.cur_ver AND ra.action_id = 'P-OP-REPORT-HANDLE'
  WHERE a.id = p_op AND a.org_id = '00000000-0000-7000-8000-0000000000f0'
    AND a.kind = '서비스 관리자' AND a.retired_at IS NULL
  LIMIT 1;
  PERFORM set_config('app.scope', prev_scope, true);
  IF v_grant IS NULL THEN
    RAISE EXCEPTION '서비스 범위 할당이 문의 접수 · 처리 상태 · 답변을 허용하지 않습니다' USING ERRCODE = 'MLA01';
  END IF;
END
$f$;

-- 접수 목록 한 쪽 — 새로 온 것이 위. p_status: 빈 값 = 모두 · '열린 것' = 닫힘이 아닌 것 · 그 밖 = 그 상태만.
CREATE FUNCTION mlaa.problem_report_page(p_op uuid, p_status text, p_limit integer, p_offset bigint)
  RETURNS TABLE (id uuid, kind text, title text, body text, svc_ver text, web_ver text, browser text, region text,
                 status text, at timestamptz, reporter_name text)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = mlaa AS $f$
#variable_conflict use_column
DECLARE
  prev_scope text := coalesce(current_setting('app.scope', true), '');
BEGIN
  PERFORM mlaa.problem_report_handler_check(p_op);
  PERFORM set_config('app.scope', 'report-handle', true);
  RETURN QUERY
    SELECT r.id, r.kind, r.title, r.text, r.svc_ver, r.web_ver, r.browser, r.region, r.status, r.at, m.name
    FROM mlaa.problem_report r
    LEFT JOIN mlaa.member m ON m.org_id = r.org_id AND m.id = r.subject_mem_id
    WHERE r.kind IN ('일반 문의', '개선 의견')
      AND (p_status IS NULL OR (p_status = '열린 것' AND r.status <> '닫힘') OR r.status = p_status)
    ORDER BY r.at DESC, r.id DESC
    LIMIT greatest(coalesce(p_limit, 50), 1) OFFSET greatest(coalesce(p_offset, 0), 0);
  PERFORM set_config('app.scope', prev_scope, true);
END
$f$;

-- 상태마다 건수 — 줄이 없는 상태는 나오지 않는다(부르는 쪽이 0으로 채운다).
CREATE FUNCTION mlaa.problem_report_counts(p_op uuid)
  RETURNS TABLE (status text, total bigint)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = mlaa AS $f$
#variable_conflict use_column
DECLARE
  prev_scope text := coalesce(current_setting('app.scope', true), '');
BEGIN
  PERFORM mlaa.problem_report_handler_check(p_op);
  PERFORM set_config('app.scope', 'report-handle', true);
  RETURN QUERY
    SELECT r.status, count(*) FROM mlaa.problem_report r WHERE r.kind IN ('일반 문의', '개선 의견') GROUP BY r.status;
  PERFORM set_config('app.scope', prev_scope, true);
END
$f$;

-- 처리 상태 바꾸기 — 넘겨받은 문의 가운데 상태가 달라지는 줄만 바꾸고, 줄마다 조직 밖 사건 한 줄(바꾼 사람 · 시각 · 앞 상태 → 새 상태)을 남긴다.
-- 돌려주는 것은 바뀐 문의의 ID. 없는 ID · 이미 그 상태인 줄은 조용히 건너뛴다(부르는 쪽이 수로 알린다).
CREATE FUNCTION mlaa.problem_report_set_status(p_op uuid, p_ids uuid[], p_status text, p_at timestamptz)
  RETURNS TABLE (id uuid)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = mlaa AS $f$
#variable_conflict use_column
DECLARE
  prev_scope text := coalesce(current_setting('app.scope', true), '');
  v_row record;
BEGIN
  PERFORM mlaa.problem_report_handler_check(p_op);
  IF p_status IS NULL OR p_status NOT IN ('접수됨', '확인 중', '답함', '닫힘') THEN
    RAISE EXCEPTION '처리 상태 값이 맞지 않습니다' USING ERRCODE = 'MLA03';
  END IF;
  PERFORM set_config('app.scope', 'report-handle', true);
  FOR v_row IN
    SELECT r.id, r.status FROM mlaa.problem_report r
    WHERE r.id = ANY (coalesce(p_ids, ARRAY[]::uuid[])) AND r.kind IN ('일반 문의', '개선 의견') AND r.status <> p_status
    ORDER BY r.id
    FOR UPDATE
  LOOP
    UPDATE mlaa.problem_report r SET status = p_status WHERE r.id = v_row.id;
    INSERT INTO mlaa.outside_event (id, kind, op_id, action_id, target, reason, at)
    VALUES (gen_random_uuid(), '문제 보고 상태 바꿈', p_op, 'P-OP-REPORT-HANDLE', v_row.id,
            v_row.status || ' → ' || p_status, p_at);
    id := v_row.id;
    RETURN NEXT;
  END LOOP;
  PERFORM set_config('app.scope', prev_scope, true);
END
$f$;

-- 위생: 모두에게 준 실행 권한을 거두고 앱 역할만 실행한다(검색 경로는 함수에 고정). 권한 확인 함수는 다른 함수 안에서만 부른다.
REVOKE ALL ON FUNCTION mlaa.problem_report_handler_check(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION mlaa.problem_report_page(uuid, text, integer, bigint) FROM PUBLIC;
REVOKE ALL ON FUNCTION mlaa.problem_report_counts(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION mlaa.problem_report_set_status(uuid, uuid[], text, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION mlaa.problem_report_page(uuid, text, integer, bigint) TO mlaa_app;
GRANT EXECUTE ON FUNCTION mlaa.problem_report_counts(uuid) TO mlaa_app;
GRANT EXECUTE ON FUNCTION mlaa.problem_report_set_status(uuid, uuid[], text, timestamptz) TO mlaa_app;
