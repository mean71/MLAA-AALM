-- 결정 요청(물음 · 선택지 · 근거)과 답(일괄 응답 · 답 기록)의 표 다섯.
--   - 결정 요청의 값은 버전마다 머리 표 한 줄과 줄 표 둘에 두고, 답은 넣기만 한다. 있는 표 · 칸 · 제약은 고치지 않는다.
-- 한 파일 = 한 트랜잭션. V1 ~ V31은 고치지 않는다.
SET search_path = mlaa, public;

-- LE-33 판단 선택지
CREATE TABLE mlaa.decision_request_option (
    rec_id uuid NOT NULL,
    ver integer NOT NULL CHECK (ver >= 1),
    no integer NOT NULL CHECK (no >= 0),
    org_id uuid NOT NULL,
    opt_no text NOT NULL CHECK (char_length(opt_no) BETWEEN 1 AND 50),
    name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 4000),
    effect text NOT NULL CHECK (char_length(effect) BETWEEN 1 AND 4000),
    cost text CHECK (cost IS NULL OR char_length(cost) BETWEEN 1 AND 4000),
    follow text CHECK (follow IS NULL OR char_length(follow) BETWEEN 1 AND 4000),
    CONSTRAINT pk_decision_request_option PRIMARY KEY (rec_id, ver, no),
    CONSTRAINT uq_decision_request_option__opt_no UNIQUE (rec_id, ver, opt_no)
);
COMMENT ON TABLE mlaa.decision_request_option IS '판단 선택지 [LE-33]';
COMMENT ON COLUMN mlaa.decision_request_option.rec_id IS '선택지의 결정 요청 [DI-212]';
COMMENT ON COLUMN mlaa.decision_request_option.ver IS '선택지의 결정 요청 버전 [DI-213]';
COMMENT ON COLUMN mlaa.decision_request_option.no IS '줄 ID(물리 전용 — 기록의 다음 줄 ID에서 받는다, 버전이 바뀌어도 같은 줄)';
COMMENT ON COLUMN mlaa.decision_request_option.org_id IS '조직(경계 칸 — 부모에서 복사, [방침 4])';
COMMENT ON COLUMN mlaa.decision_request_option.opt_no IS '선택지 ID [DI-206] — 글 칸(서버가 매기는 줄 번호 — 추천 · 답이 가리키는 열쇠)';
COMMENT ON COLUMN mlaa.decision_request_option.name IS '선택지 이름 [DI-207]';
COMMENT ON COLUMN mlaa.decision_request_option.effect IS '고르면 무엇이 바뀌나 / 사람이 겪는 일 [DI-208]';
COMMENT ON COLUMN mlaa.decision_request_option.cost IS '비용·보장 영향 [DI-209]';
COMMENT ON COLUMN mlaa.decision_request_option.follow IS '결과로 생기는 후속 [DI-210]';
GRANT SELECT, INSERT ON mlaa.decision_request_option TO mlaa_app;
GRANT SELECT ON mlaa.decision_request_option TO mlaa_maintenance;
ALTER TABLE mlaa.decision_request_option ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.decision_request_option FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.decision_request_option FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);
CREATE TRIGGER tg_decision_request_option__line_id BEFORE INSERT ON mlaa.decision_request_option FOR EACH ROW EXECUTE FUNCTION mlaa.tg_design_line_id();

-- LE-32 결정 요청 버전
CREATE TABLE mlaa.decision_request_version (
    rec_id uuid NOT NULL,
    ver integer NOT NULL CHECK (ver >= 1),
    org_id uuid NOT NULL,
    question text NOT NULL CHECK (char_length(question) BETWEEN 1 AND 4000),
    class text NOT NULL CHECK (char_length(class) BETWEEN 1 AND 100),
    kind text NOT NULL CHECK (kind IN ('제품 동작', '보장 수준', '비용', '값', '사용자 행동', '문서 승인', '기술 선택', '수정 요청', '저장 필요성 검토')),
    blocks_id uuid,
    blocks_ver integer CHECK (blocks_ver >= 1),
    reco_no text CHECK (reco_no IS NULL OR char_length(reco_no) BETWEEN 1 AND 50),
    noreco_reason text CHECK (noreco_reason IS NULL OR char_length(noreco_reason) BETWEEN 1 AND 4000),
    close text CHECK (close IN ('보류', '대체', '취소', '반영 확인')),
    close_reason text CHECK (close_reason IS NULL OR char_length(close_reason) BETWEEN 1 AND 20000),
    verdict text CHECK (verdict IN ('저장', '조회로 대체', '기존 구조에 통합', '판단 보류')),
    cand_name text CHECK (cand_name IS NULL OR char_length(cand_name) BETWEEN 1 AND 200),
    scope text CHECK (scope IS NULL OR char_length(scope) BETWEEN 1 AND 20000),
    CONSTRAINT pk_decision_request_version PRIMARY KEY (rec_id, ver),
    CONSTRAINT uq_decision_request_version__org_key UNIQUE (org_id, rec_id, ver),
    CONSTRAINT ck_decision_request_version__blocks_pair CHECK ((blocks_id IS NULL) = (blocks_ver IS NULL)),
    CONSTRAINT ck_decision_request_version__reco_one CHECK (reco_no IS NULL OR noreco_reason IS NULL),
    CONSTRAINT ck_decision_request_version__close_reason CHECK (close_reason IS NULL OR close IS NOT NULL)
);
COMMENT ON TABLE mlaa.decision_request_version IS '결정 요청 버전 [LE-32]';
COMMENT ON COLUMN mlaa.decision_request_version.rec_id IS '버전의 기록 [DI-144]';
COMMENT ON COLUMN mlaa.decision_request_version.ver IS '버전 번호 [DI-145]';
COMMENT ON COLUMN mlaa.decision_request_version.org_id IS '조직(경계 칸 — 부모에서 복사, [방침 4])';
COMMENT ON COLUMN mlaa.decision_request_version.question IS '물음 [DI-189]';
COMMENT ON COLUMN mlaa.decision_request_version.class IS '분류 [DI-190] — 값 목록은 종류 정의에(조직이 더할 수 있어 DB에서 값을 막지 않는다)';
COMMENT ON COLUMN mlaa.decision_request_version.kind IS '종류 [DI-191]';
COMMENT ON COLUMN mlaa.decision_request_version.blocks_id IS '막는 WBS 요소 [DI-193]';
COMMENT ON COLUMN mlaa.decision_request_version.blocks_ver IS '막는 WBS 요소의 버전 [DI-194]';
COMMENT ON COLUMN mlaa.decision_request_version.reco_no IS '추천 선택지 [DI-195] — 같은 버전의 선택지 번호 — 비면 추천 못 함';
COMMENT ON COLUMN mlaa.decision_request_version.noreco_reason IS '추천 못 함 이유 [DI-196]';
COMMENT ON COLUMN mlaa.decision_request_version.close IS '결정 요청 닫음 [DI-202]';
COMMENT ON COLUMN mlaa.decision_request_version.close_reason IS '결정 요청 닫는 까닭 [DI-1476]';
COMMENT ON COLUMN mlaa.decision_request_version.verdict IS '저장 필요성 결론 [DI-1232]';
COMMENT ON COLUMN mlaa.decision_request_version.cand_name IS '검토 후보 이름 [DI-1233]';
COMMENT ON COLUMN mlaa.decision_request_version.scope IS '조사 범위 [DI-1234]';
CREATE INDEX ix_decision_request_version__blocks ON mlaa.decision_request_version (org_id, blocks_id) WHERE blocks_id IS NOT NULL;
GRANT SELECT, INSERT ON mlaa.decision_request_version TO mlaa_app;
GRANT SELECT ON mlaa.decision_request_version TO mlaa_maintenance;
ALTER TABLE mlaa.decision_request_version ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.decision_request_version FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.decision_request_version FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);

-- LE-34 판단 근거
CREATE TABLE mlaa.decision_request_basis (
    rec_id uuid NOT NULL,
    ver integer NOT NULL CHECK (ver >= 1),
    no integer NOT NULL CHECK (no >= 0),
    org_id uuid NOT NULL,
    basis_no text NOT NULL CHECK (char_length(basis_no) BETWEEN 1 AND 50),
    basis_text text NOT NULL CHECK (char_length(basis_text) BETWEEN 1 AND 4000),
    mark text NOT NULL CHECK (mark IN ('확인함', '일반 사실 — 확인 안 함')),
    item text CHECK (item IN ('독립 사실', '생성 책임', '직접 수정', '기존 원천', '조회 대안', '보존 이유', '동기화 책임')),
    item_state text CHECK (item_state IN ('미확인', '해당 없음', '판정 완료')),
    CONSTRAINT pk_decision_request_basis PRIMARY KEY (rec_id, ver, no),
    CONSTRAINT uq_decision_request_basis__basis_no UNIQUE (rec_id, ver, basis_no),
    CONSTRAINT ck_decision_request_basis__item_pair CHECK ((item IS NULL) = (item_state IS NULL))
);
COMMENT ON TABLE mlaa.decision_request_basis IS '판단 근거 [LE-34]';
COMMENT ON COLUMN mlaa.decision_request_basis.rec_id IS '근거의 결정 요청 [DI-197]';
COMMENT ON COLUMN mlaa.decision_request_basis.ver IS '근거의 결정 요청 버전 [DI-198]';
COMMENT ON COLUMN mlaa.decision_request_basis.no IS '줄 ID(물리 전용 — 기록의 다음 줄 ID에서 받는다, 버전이 바뀌어도 같은 줄)';
COMMENT ON COLUMN mlaa.decision_request_basis.org_id IS '조직(경계 칸 — 부모에서 복사, [방침 4])';
COMMENT ON COLUMN mlaa.decision_request_basis.basis_no IS '근거 순번 [DI-199] — 글 칸(서버가 매기는 줄 번호)';
COMMENT ON COLUMN mlaa.decision_request_basis.basis_text IS '근거 글 [DI-200]';
COMMENT ON COLUMN mlaa.decision_request_basis.mark IS '근거 표시 [DI-201]';
COMMENT ON COLUMN mlaa.decision_request_basis.item IS '검토 항목 [DI-1230]';
COMMENT ON COLUMN mlaa.decision_request_basis.item_state IS '항목 상태 [DI-1231]';
CREATE UNIQUE INDEX ux_decision_request_basis__item ON mlaa.decision_request_basis (rec_id, ver, item) WHERE item IS NOT NULL;
GRANT SELECT, INSERT ON mlaa.decision_request_basis TO mlaa_app;
GRANT SELECT ON mlaa.decision_request_basis TO mlaa_maintenance;
ALTER TABLE mlaa.decision_request_basis ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.decision_request_basis FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.decision_request_basis FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);
CREATE TRIGGER tg_decision_request_basis__line_id BEFORE INSERT ON mlaa.decision_request_basis FOR EACH ROW EXECUTE FUNCTION mlaa.tg_design_line_id();

-- LE-35 일괄 응답
CREATE TABLE mlaa.response_batch (
    id uuid NOT NULL,
    org_id uuid NOT NULL,
    link_id uuid NOT NULL,
    at timestamptz NOT NULL,
    session_id uuid NOT NULL,
    CONSTRAINT pk_response_batch PRIMARY KEY (id),
    CONSTRAINT uq_response_batch__org_key UNIQUE (org_id, id)
);
COMMENT ON TABLE mlaa.response_batch IS '일괄 응답 [LE-35]';
COMMENT ON COLUMN mlaa.response_batch.id IS '일괄 응답 ID [DI-214]';
COMMENT ON COLUMN mlaa.response_batch.org_id IS '조직(경계 칸 — 부모에서 복사, [방침 4])';
COMMENT ON COLUMN mlaa.response_batch.link_id IS '답한 연결 기록 [DI-215]';
COMMENT ON COLUMN mlaa.response_batch.at IS '답한 시각 [DI-218]';
COMMENT ON COLUMN mlaa.response_batch.session_id IS '답한 세션 [DI-1049] — 값만 둔다 — 세션 줄은 끝나면 지워질 수 있어 외래 키를 걸지 않는다';
CREATE INDEX ix_response_batch__link_at ON mlaa.response_batch (org_id, link_id, at);
GRANT SELECT, INSERT ON mlaa.response_batch TO mlaa_app;
GRANT SELECT ON mlaa.response_batch TO mlaa_maintenance;
ALTER TABLE mlaa.response_batch ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.response_batch FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.response_batch FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);

-- LE-36 답 기록
CREATE TABLE mlaa.decision_answer (
    id uuid NOT NULL,
    org_id uuid NOT NULL,
    batch_id uuid NOT NULL,
    item_id uuid NOT NULL,
    item_ver integer NOT NULL CHECK (item_ver >= 1),
    choice_no text CHECK (choice_no IS NULL OR char_length(choice_no) BETWEEN 1 AND 50),
    utter text CHECK (utter IS NULL OR char_length(utter) BETWEEN 1 AND 20000),
    CONSTRAINT pk_decision_answer PRIMARY KEY (id),
    CONSTRAINT uq_decision_answer__org_key UNIQUE (org_id, id),
    CONSTRAINT uq_decision_answer__batch_item UNIQUE (batch_id, item_id),
    CONSTRAINT ck_decision_answer__choice_or_utter CHECK (choice_no IS NOT NULL OR utter IS NOT NULL)
);
COMMENT ON TABLE mlaa.decision_answer IS '답 기록 [LE-36]';
COMMENT ON COLUMN mlaa.decision_answer.id IS '답 기록 ID [DI-219]';
COMMENT ON COLUMN mlaa.decision_answer.org_id IS '조직(경계 칸 — 부모에서 복사, [방침 4])';
COMMENT ON COLUMN mlaa.decision_answer.batch_id IS '답의 일괄 응답 [DI-220]';
COMMENT ON COLUMN mlaa.decision_answer.item_id IS '답한 항목 [DI-221]';
COMMENT ON COLUMN mlaa.decision_answer.item_ver IS '답한 항목 버전 [DI-222]';
COMMENT ON COLUMN mlaa.decision_answer.choice_no IS '고른 선택지 [DI-223] — 답한 버전의 선택지 번호 — 비면 글 답';
COMMENT ON COLUMN mlaa.decision_answer.utter IS '원천 발언 [DI-224]';
CREATE INDEX ix_decision_answer__item ON mlaa.decision_answer (org_id, item_id, item_ver);
GRANT SELECT, INSERT ON mlaa.decision_answer TO mlaa_app;
GRANT SELECT ON mlaa.decision_answer TO mlaa_maintenance;
ALTER TABLE mlaa.decision_answer ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.decision_answer FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.decision_answer FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);

ALTER TABLE mlaa.decision_request_option ADD CONSTRAINT fk_decision_request_option__record_version_1 FOREIGN KEY (org_id, rec_id, ver) REFERENCES mlaa.record_version (org_id, rec_id, ver);  -- 결정 요청 버전이 선택지를 가진다
ALTER TABLE mlaa.decision_request_option ADD CONSTRAINT fk_decision_request_option__organization_2 FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);  -- 조직 경계
ALTER TABLE mlaa.decision_request_version ADD CONSTRAINT fk_decision_request_version__record_version_1 FOREIGN KEY (org_id, rec_id, ver) REFERENCES mlaa.record_version (org_id, rec_id, ver);  -- 기록 버전의 하위 유형
ALTER TABLE mlaa.decision_request_version ADD CONSTRAINT fk_decision_request_version__record_version_2 FOREIGN KEY (org_id, blocks_id, blocks_ver) REFERENCES mlaa.record_version (org_id, rec_id, ver);  -- 막는 작업의 그때 버전은 실제로 있는 버전
ALTER TABLE mlaa.decision_request_version ADD CONSTRAINT fk_decision_request_version__organization_3 FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);  -- 조직 경계
ALTER TABLE mlaa.decision_request_version ADD CONSTRAINT fk_decision_request_version__decision_request_option_4 FOREIGN KEY (rec_id, ver, reco_no) REFERENCES mlaa.decision_request_option (rec_id, ver, opt_no) DEFERRABLE INITIALLY DEFERRED;  -- 추천은 같은 버전의 선택지
ALTER TABLE mlaa.decision_request_basis ADD CONSTRAINT fk_decision_request_basis__record_version_1 FOREIGN KEY (org_id, rec_id, ver) REFERENCES mlaa.record_version (org_id, rec_id, ver);  -- 결정 요청 버전이 근거를 가진다
ALTER TABLE mlaa.decision_request_basis ADD CONSTRAINT fk_decision_request_basis__organization_2 FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);  -- 조직 경계
ALTER TABLE mlaa.response_batch ADD CONSTRAINT fk_response_batch__account_link_1 FOREIGN KEY (link_id) REFERENCES mlaa.account_link (id);  -- 답한 사람의 그때 연결
ALTER TABLE mlaa.response_batch ADD CONSTRAINT fk_response_batch__organization_2 FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);  -- 조직 경계
ALTER TABLE mlaa.decision_answer ADD CONSTRAINT fk_decision_answer__response_batch_1 FOREIGN KEY (org_id, batch_id) REFERENCES mlaa.response_batch (org_id, id);  -- 일괄 응답이 답 기록을 묶는다
ALTER TABLE mlaa.decision_answer ADD CONSTRAINT fk_decision_answer__decision_request_version_2 FOREIGN KEY (org_id, item_id, item_ver) REFERENCES mlaa.decision_request_version (org_id, rec_id, ver);  -- 답은 그 버전의 결정 요청을 가리킨다
ALTER TABLE mlaa.decision_answer ADD CONSTRAINT fk_decision_answer__decision_request_option_3 FOREIGN KEY (item_id, item_ver, choice_no) REFERENCES mlaa.decision_request_option (rec_id, ver, opt_no);  -- 고른 선택지는 답한 버전의 선택지
ALTER TABLE mlaa.decision_answer ADD CONSTRAINT fk_decision_answer__organization_4 FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);  -- 조직 경계
