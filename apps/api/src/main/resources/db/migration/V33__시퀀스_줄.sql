-- 시퀀스의 줄 표 셋 — 참여자 · 메시지 · 조각.
--   - 더하기만 한다. 있는 표 · 칸 · 제약은 고치지 않는다(종류 이름 「시퀀스」는 이미 받는다).
--   - 순번 셋은 화면이 줄 차례로 채워 보낸다(메시지가 참여자를, 조각이 메시지를 순번으로 가리킨다).
-- 한 파일 = 한 트랜잭션. V1 ~ V32는 고치지 않는다.
SET search_path = mlaa, public;

-- LE-102 시퀀스 참여자 — 조직 경계: 조직 · 생애: 판 표 안
CREATE TABLE mlaa.seq_participant (
    rec_id uuid NOT NULL,
    ver integer NOT NULL CHECK (ver >= 1),
    no integer NOT NULL CHECK (no >= 0),
    org_id uuid NOT NULL,
    part_no text NOT NULL CHECK (char_length(part_no) BETWEEN 1 AND 50),
    el_id uuid NOT NULL,
    CONSTRAINT pk_seq_participant PRIMARY KEY (rec_id, ver, no),
    CONSTRAINT uq_seq_participant__part_no UNIQUE (rec_id, ver, part_no)
);
COMMENT ON TABLE mlaa.seq_participant IS '시퀀스 참여자 [LE-102]';
COMMENT ON COLUMN mlaa.seq_participant.rec_id IS '줄의 기록 [DI-144]';
COMMENT ON COLUMN mlaa.seq_participant.ver IS '줄의 기록 버전 [DI-145]';
COMMENT ON COLUMN mlaa.seq_participant.no IS '줄 ID(물리 전용 — 기록의 다음 줄 ID에서 받는다, 버전이 바뀌어도 같은 줄)';
COMMENT ON COLUMN mlaa.seq_participant.org_id IS '조직(경계 칸 — 부모에서 복사, [방침 4])';
COMMENT ON COLUMN mlaa.seq_participant.part_no IS '참여자 순번 [DI-673]';
COMMENT ON COLUMN mlaa.seq_participant.el_id IS '참여자 요소 [DI-674]';

ALTER TABLE mlaa.seq_participant ADD CONSTRAINT fk_seq_participant__record_version_1 FOREIGN KEY (org_id, rec_id, ver) REFERENCES mlaa.record_version (org_id, rec_id, ver);  -- 기록 버전이 줄을 가진다
ALTER TABLE mlaa.seq_participant ADD CONSTRAINT fk_seq_participant__organization_2 FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);  -- 조직 경계
ALTER TABLE mlaa.seq_participant ADD CONSTRAINT fk_seq_participant__record_3 FOREIGN KEY (org_id, el_id) REFERENCES mlaa.record (org_id, id);  -- 참여자가 아키텍처 요소 기록을 가리킨다
CREATE INDEX ix_seq_participant__el ON mlaa.seq_participant (el_id);
GRANT SELECT, INSERT ON mlaa.seq_participant TO mlaa_app;
GRANT SELECT ON mlaa.seq_participant TO mlaa_maintenance;
ALTER TABLE mlaa.seq_participant ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.seq_participant FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.seq_participant FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);
CREATE TRIGGER tg_seq_participant__line_id BEFORE INSERT ON mlaa.seq_participant FOR EACH ROW EXECUTE FUNCTION mlaa.tg_design_line_id();

-- LE-103 시퀀스 메시지 — 조직 경계: 조직 · 생애: 판 표 안
CREATE TABLE mlaa.seq_message (
    rec_id uuid NOT NULL,
    ver integer NOT NULL CHECK (ver >= 1),
    no integer NOT NULL CHECK (no >= 0),
    org_id uuid NOT NULL,
    msg_no text NOT NULL CHECK (char_length(msg_no) BETWEEN 1 AND 50),
    from_part text NOT NULL CHECK (char_length(from_part) BETWEEN 1 AND 50),
    to_part text NOT NULL CHECK (char_length(to_part) BETWEEN 1 AND 50),
    msg_text text NOT NULL CHECK (char_length(msg_text) BETWEEN 1 AND 20000),
    api_id uuid,
    is_sync boolean NOT NULL DEFAULT true,
    is_reply boolean NOT NULL DEFAULT false,
    CONSTRAINT pk_seq_message PRIMARY KEY (rec_id, ver, no),
    CONSTRAINT uq_seq_message__msg_no UNIQUE (rec_id, ver, msg_no)
);
COMMENT ON TABLE mlaa.seq_message IS '시퀀스 메시지 [LE-103]';
COMMENT ON COLUMN mlaa.seq_message.rec_id IS '줄의 기록 [DI-144]';
COMMENT ON COLUMN mlaa.seq_message.ver IS '줄의 기록 버전 [DI-145]';
COMMENT ON COLUMN mlaa.seq_message.no IS '줄 ID(물리 전용 — 기록의 다음 줄 ID에서 받는다, 버전이 바뀌어도 같은 줄)';
COMMENT ON COLUMN mlaa.seq_message.org_id IS '조직(경계 칸 — 부모에서 복사, [방침 4])';
COMMENT ON COLUMN mlaa.seq_message.msg_no IS '메시지 순서 [DI-675]';
COMMENT ON COLUMN mlaa.seq_message.from_part IS '보내는 참여자 [DI-676]';
COMMENT ON COLUMN mlaa.seq_message.to_part IS '받는 참여자 [DI-677]';
COMMENT ON COLUMN mlaa.seq_message.msg_text IS '메시지 내용 [DI-678]';
COMMENT ON COLUMN mlaa.seq_message.api_id IS '메시지 API [DI-679]';
COMMENT ON COLUMN mlaa.seq_message.is_sync IS '동기 여부 [DI-680]';
COMMENT ON COLUMN mlaa.seq_message.is_reply IS '응답 메시지 여부 [DI-681]';

ALTER TABLE mlaa.seq_message ADD CONSTRAINT fk_seq_message__record_version_1 FOREIGN KEY (org_id, rec_id, ver) REFERENCES mlaa.record_version (org_id, rec_id, ver);  -- 기록 버전이 줄을 가진다
ALTER TABLE mlaa.seq_message ADD CONSTRAINT fk_seq_message__organization_2 FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);  -- 조직 경계
ALTER TABLE mlaa.seq_message ADD CONSTRAINT fk_seq_message__record_3 FOREIGN KEY (org_id, api_id) REFERENCES mlaa.record (org_id, id);  -- 메시지가 API 기록을 가리킨다
ALTER TABLE mlaa.seq_message ADD CONSTRAINT fk_seq_message__seq_participant_4 FOREIGN KEY (rec_id, ver, from_part) REFERENCES mlaa.seq_participant (rec_id, ver, part_no) DEFERRABLE INITIALLY DEFERRED;  -- 보내는 쪽은 같은 버전의 참여자
ALTER TABLE mlaa.seq_message ADD CONSTRAINT fk_seq_message__seq_participant_5 FOREIGN KEY (rec_id, ver, to_part) REFERENCES mlaa.seq_participant (rec_id, ver, part_no) DEFERRABLE INITIALLY DEFERRED;  -- 받는 쪽은 같은 버전의 참여자
CREATE INDEX ix_seq_message__api ON mlaa.seq_message (api_id) WHERE api_id IS NOT NULL;
GRANT SELECT, INSERT ON mlaa.seq_message TO mlaa_app;
GRANT SELECT ON mlaa.seq_message TO mlaa_maintenance;
ALTER TABLE mlaa.seq_message ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.seq_message FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.seq_message FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);
CREATE TRIGGER tg_seq_message__line_id BEFORE INSERT ON mlaa.seq_message FOR EACH ROW EXECUTE FUNCTION mlaa.tg_design_line_id();

-- LE-104 시퀀스 조각 — 조직 경계: 조직 · 생애: 판 표 안
CREATE TABLE mlaa.seq_fragment (
    rec_id uuid NOT NULL,
    ver integer NOT NULL CHECK (ver >= 1),
    no integer NOT NULL CHECK (no >= 0),
    org_id uuid NOT NULL,
    frag_no text NOT NULL CHECK (char_length(frag_no) BETWEEN 1 AND 50),
    kind text NOT NULL CHECK (kind IN ('대안', '선택', '반복')),
    cond text CHECK (cond IS NULL OR char_length(cond) BETWEEN 1 AND 20000),
    first_msg text NOT NULL CHECK (char_length(first_msg) BETWEEN 1 AND 50),
    last_msg text NOT NULL CHECK (char_length(last_msg) BETWEEN 1 AND 50),
    CONSTRAINT pk_seq_fragment PRIMARY KEY (rec_id, ver, no),
    CONSTRAINT uq_seq_fragment__frag_no UNIQUE (rec_id, ver, frag_no)
);
COMMENT ON TABLE mlaa.seq_fragment IS '시퀀스 조각 [LE-104]';
COMMENT ON COLUMN mlaa.seq_fragment.rec_id IS '줄의 기록 [DI-144]';
COMMENT ON COLUMN mlaa.seq_fragment.ver IS '줄의 기록 버전 [DI-145]';
COMMENT ON COLUMN mlaa.seq_fragment.no IS '줄 ID(물리 전용 — 기록의 다음 줄 ID에서 받는다, 버전이 바뀌어도 같은 줄)';
COMMENT ON COLUMN mlaa.seq_fragment.org_id IS '조직(경계 칸 — 부모에서 복사, [방침 4])';
COMMENT ON COLUMN mlaa.seq_fragment.frag_no IS '조각 순번 [DI-682]';
COMMENT ON COLUMN mlaa.seq_fragment.kind IS '조각 종류 [DI-683]';
COMMENT ON COLUMN mlaa.seq_fragment.cond IS '조각 조건 [DI-684]';
COMMENT ON COLUMN mlaa.seq_fragment.first_msg IS '조각 첫 메시지 [DI-685]';
COMMENT ON COLUMN mlaa.seq_fragment.last_msg IS '조각 끝 메시지 [DI-686]';

ALTER TABLE mlaa.seq_fragment ADD CONSTRAINT fk_seq_fragment__record_version_1 FOREIGN KEY (org_id, rec_id, ver) REFERENCES mlaa.record_version (org_id, rec_id, ver);  -- 기록 버전이 줄을 가진다
ALTER TABLE mlaa.seq_fragment ADD CONSTRAINT fk_seq_fragment__organization_2 FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);  -- 조직 경계
ALTER TABLE mlaa.seq_fragment ADD CONSTRAINT fk_seq_fragment__seq_message_3 FOREIGN KEY (rec_id, ver, first_msg) REFERENCES mlaa.seq_message (rec_id, ver, msg_no) DEFERRABLE INITIALLY DEFERRED;  -- 첫 메시지는 같은 버전의 메시지
ALTER TABLE mlaa.seq_fragment ADD CONSTRAINT fk_seq_fragment__seq_message_4 FOREIGN KEY (rec_id, ver, last_msg) REFERENCES mlaa.seq_message (rec_id, ver, msg_no) DEFERRABLE INITIALLY DEFERRED;  -- 끝 메시지는 같은 버전의 메시지
GRANT SELECT, INSERT ON mlaa.seq_fragment TO mlaa_app;
GRANT SELECT ON mlaa.seq_fragment TO mlaa_maintenance;
ALTER TABLE mlaa.seq_fragment ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.seq_fragment FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.seq_fragment FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);
CREATE TRIGGER tg_seq_fragment__line_id BEFORE INSERT ON mlaa.seq_fragment FOR EACH ROW EXECUTE FUNCTION mlaa.tg_design_line_id();
