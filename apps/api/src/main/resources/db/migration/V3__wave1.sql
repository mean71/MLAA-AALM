-- 물결 1 — 논리 설계 5.4판에서 생성(gen_wave01.py). 손으로 고치지 않는다: 고칠 것은 생성기 · 손 SQL(hand-wave1.sql) · 논리 모델에서.
-- 테이블 16
SET search_path = mlaa, public;

-- LE-25 기록 — 조직 경계: 조직 · 생애: 상태 기계
CREATE TABLE mlaa.record (
    id uuid NOT NULL,
    org_id uuid NOT NULL,
    kind text NOT NULL CHECK (kind IN ('요구', '결정', 'WBS 요소', '결정 요청', '요구사항 문서', '화면', '화면 흐름', '화면 이동', '테이블', '컬럼', '테이블 관계', '색인', '전환 계획', '전환 회차', 'API', 'API 칸', '오류 코드', '외부 연계', '전문 항목', '아키텍처 요소', '아키텍처 관계', '자산', '신뢰 경계', '위협', '대응책', '시퀀스', '상태 전이', '프로그램 설계', '품질 속성 시나리오', '제약', '정의서 절 글', '그림', '시험 계획', '시험 시나리오', '시험 케이스', '시험 회차', '결함', '헌장', '목표', '성과 지표', '이해관계자', '페르소나', '원 요구', '업무 흐름', '활동', '문제점', '개선', '유스케이스', '위험', '기술 부채', '화면 설계서', '용량 산정', '조회 정의', '조회 항목', '보존 정책 항목', '테이블 제약', '모델링 방침', '무결성 규칙')),
    project_id uuid NOT NULL,
    no text NOT NULL CHECK (char_length(no) <= 500),
    ext_id text CHECK (char_length(ext_id) <= 500),
    trashed_at timestamptz,
    trashed_by_id uuid,
    purged_at timestamptz,
    CONSTRAINT pk_record PRIMARY KEY (id),
    CONSTRAINT uq_record__org_key UNIQUE (org_id, id)
);
COMMENT ON COLUMN mlaa.record.id IS '기록 ID [DI-141]';
COMMENT ON COLUMN mlaa.record.org_id IS '조직(경계 칸 — 부모에서 복사, [방침 4])';
COMMENT ON COLUMN mlaa.record.kind IS '기록 종류 [DI-142]';
COMMENT ON COLUMN mlaa.record.project_id IS '기록의 프로젝트 [DI-143]';
COMMENT ON COLUMN mlaa.record.no IS '기록 번호 [DI-324]';
COMMENT ON COLUMN mlaa.record.ext_id IS '바깥 ID [DI-404]';
COMMENT ON COLUMN mlaa.record.trashed_at IS '휴지통에 옮긴 때 [DI-1377]';
COMMENT ON COLUMN mlaa.record.trashed_by_id IS '휴지통에 옮긴 계정 [DI-1378]';
COMMENT ON COLUMN mlaa.record.purged_at IS '영구 삭제 시각 [DI-1379]';

-- LE-26 기록 버전 — 조직 경계: 조직 · 생애: 판 표
CREATE TABLE mlaa.record_version (
    rec_id uuid NOT NULL,
    ver integer NOT NULL CHECK (ver >= 1),
    org_id uuid NOT NULL,
    archived boolean NOT NULL,
    title text CHECK (char_length(title) BETWEEN 1 AND 200),
    description text CHECK (char_length(description) <= 20000),
    git_link text CHECK (char_length(git_link) <= 2048 AND git_link ~ '^https?://'),
    guide_ver text CHECK (char_length(guide_ver) <= 500),
    conn_id uuid,
    origin text NOT NULL CHECK (origin IN ('웹', 'MCP', '서버 상태', '가져오기')),
    proposal_id uuid,
    at timestamptz NOT NULL,
    basis text CHECK (char_length(basis) <= 20000),
    import_run_id uuid,
    migr_appr boolean,
    def_ver text NOT NULL CHECK (char_length(def_ver) <= 500),
    migr_basis text CHECK (char_length(migr_basis) <= 20000),
    acc_id uuid NOT NULL,
    approval_id uuid,
    field_values jsonb DEFAULT '{}'::jsonb NOT NULL CHECK (jsonb_typeof(field_values) = 'object'),
    CONSTRAINT pk_record_version PRIMARY KEY (rec_id, ver),
    CONSTRAINT uq_record_version__org_key UNIQUE (org_id, rec_id, ver)
);
COMMENT ON COLUMN mlaa.record_version.rec_id IS '버전의 기록 [DI-144]';
COMMENT ON COLUMN mlaa.record_version.ver IS '버전 번호 [DI-145]';
COMMENT ON COLUMN mlaa.record_version.org_id IS '조직(경계 칸 — 부모에서 복사, [방침 4])';
COMMENT ON COLUMN mlaa.record_version.archived IS '보관 상태 [DI-146]';
COMMENT ON COLUMN mlaa.record_version.title IS '제목·이름 [DI-147]';
COMMENT ON COLUMN mlaa.record_version.description IS '설명 [DI-148]';
COMMENT ON COLUMN mlaa.record_version.git_link IS 'Git 링크 [DI-149]';
COMMENT ON COLUMN mlaa.record_version.guide_ver IS '버전을 만든 지침 버전 [DI-150]';
COMMENT ON COLUMN mlaa.record_version.conn_id IS '만든 에이전트 연결 [DI-152]';
COMMENT ON COLUMN mlaa.record_version.origin IS '출처 [DI-153]';
COMMENT ON COLUMN mlaa.record_version.proposal_id IS '버전을 만든 변경 요청 [DI-154]';
COMMENT ON COLUMN mlaa.record_version.at IS '버전 만든 시각(마지막 갱신 시각) [DI-155]';
COMMENT ON COLUMN mlaa.record_version.basis IS '승인 근거 요지 [DI-339]';
COMMENT ON COLUMN mlaa.record_version.import_run_id IS '버전을 만든 가져오기 회차 [DI-410]';
COMMENT ON COLUMN mlaa.record_version.migr_appr IS '이관 근거 표지 [DI-933]';
COMMENT ON COLUMN mlaa.record_version.def_ver IS '기록 종류 정의 버전 [DI-1009]';
COMMENT ON COLUMN mlaa.record_version.migr_basis IS '이관 근거 [DI-1228]';
COMMENT ON COLUMN mlaa.record_version.acc_id IS '만든 구성원 계정 [DI-1347]';
COMMENT ON COLUMN mlaa.record_version.approval_id IS '버전을 직접 승인한 승인 기록 [DI-1376]';
COMMENT ON COLUMN mlaa.record_version.field_values IS '종류별 칸 값 묶음(기록 종류 정의로 검증)';

-- LE-61 기록 종류 규칙 — 조직 경계: 조직 · 생애: 상태 기계
CREATE TABLE mlaa.record_kind_rule (
    project_id uuid NOT NULL,
    kind text NOT NULL CHECK (kind IN ('요구', '결정', 'WBS 요소', '결정 요청', '요구사항 문서', '화면', '화면 흐름', '화면 이동', '테이블', '컬럼', '테이블 관계', '색인', '전환 계획', '전환 회차', 'API', 'API 칸', '오류 코드', '외부 연계', '전문 항목', '아키텍처 요소', '아키텍처 관계', '자산', '신뢰 경계', '위협', '대응책', '시퀀스', '상태 전이', '프로그램 설계', '품질 속성 시나리오', '제약', '정의서 절 글', '그림', '시험 계획', '시험 시나리오', '시험 케이스', '시험 회차', '결함', '헌장', '목표', '성과 지표', '이해관계자', '페르소나', '원 요구', '업무 흐름', '활동', '문제점', '개선', '유스케이스', '위험', '기술 부채', '화면 설계서', '용량 산정', '조회 정의', '조회 항목', '보존 정책 항목', '테이블 제약', '모델링 방침', '무결성 규칙')),
    org_id uuid NOT NULL,
    prefix text NOT NULL CHECK (char_length(prefix) <= 500),
    digits integer NOT NULL CHECK (digits >= 0),
    hier text CHECK (char_length(hier) <= 500),
    approvable boolean NOT NULL,
    canon text NOT NULL CHECK (canon IN ('바깥 원천', '서비스')),
    handover_at timestamptz,
    action text NOT NULL CHECK (action ~ '^P-[A-Z0-9-]+$'),
    canon_apr_id uuid,
    CONSTRAINT pk_record_kind_rule PRIMARY KEY (project_id, kind)
);
COMMENT ON COLUMN mlaa.record_kind_rule.project_id IS '번호 형식의 프로젝트 [DI-446]';
COMMENT ON COLUMN mlaa.record_kind_rule.kind IS '번호 형식의 기록 종류 [DI-447]';
COMMENT ON COLUMN mlaa.record_kind_rule.org_id IS '조직(경계 칸 — 부모에서 복사, [방침 4])';
COMMENT ON COLUMN mlaa.record_kind_rule.prefix IS '번호 접두어 [DI-448]';
COMMENT ON COLUMN mlaa.record_kind_rule.digits IS '번호 자릿수 [DI-449]';
COMMENT ON COLUMN mlaa.record_kind_rule.hier IS '번호 계층 형식 [DI-450]';
COMMENT ON COLUMN mlaa.record_kind_rule.approvable IS '승인 대상 여부 [DI-937]';
COMMENT ON COLUMN mlaa.record_kind_rule.canon IS '정본 위치 [DI-938]';
COMMENT ON COLUMN mlaa.record_kind_rule.handover_at IS '정본 전환 확정 시각 [DI-939]';
COMMENT ON COLUMN mlaa.record_kind_rule.action IS '종류 쓰기 행위 [DI-940]';
COMMENT ON COLUMN mlaa.record_kind_rule.canon_apr_id IS '정본 전환 승인 [DI-1008]';

-- LE-60 본문 인용 — 조직 경계: 조직 · 생애: 판 표 안
CREATE TABLE mlaa.body_citation (
    rec_id uuid NOT NULL,
    ver integer NOT NULL CHECK (ver >= 1),
    no integer NOT NULL CHECK (no >= 0),
    org_id uuid NOT NULL,
    field text NOT NULL CHECK (char_length(field) BETWEEN 1 AND 200),
    target_id uuid,
    target_item text CHECK (char_length(target_item) <= 500),
    target_ver integer NOT NULL CHECK (target_ver >= 1),
    raw text NOT NULL CHECK (char_length(raw) <= 500),
    CONSTRAINT pk_body_citation PRIMARY KEY (rec_id, ver, no)
);
COMMENT ON COLUMN mlaa.body_citation.rec_id IS '버전의 기록 [DI-144]';
COMMENT ON COLUMN mlaa.body_citation.ver IS '버전 번호 [DI-145]';
COMMENT ON COLUMN mlaa.body_citation.no IS '인용 순번 [DI-442]';
COMMENT ON COLUMN mlaa.body_citation.org_id IS '조직(경계 칸 — 부모에서 복사, [방침 4])';
COMMENT ON COLUMN mlaa.body_citation.field IS '인용이 든 칸 [DI-443]';
COMMENT ON COLUMN mlaa.body_citation.target_id IS '인용 대상 기록 [DI-444]';
COMMENT ON COLUMN mlaa.body_citation.target_item IS '인용 대상 줄 [DI-445]';
COMMENT ON COLUMN mlaa.body_citation.target_ver IS '인용 대상 그때 버전 [DI-1007]';
COMMENT ON COLUMN mlaa.body_citation.raw IS '입력한 인용 표기 [DI-1223]';

-- LE-58 파일 — 조직 경계: 조직 · 생애: 추가만
CREATE TABLE mlaa.file_object (
    id uuid NOT NULL,
    org_id uuid NOT NULL,
    by_id uuid NOT NULL,
    name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 200),
    type text NOT NULL CHECK (char_length(type) <= 500),
    size integer NOT NULL CHECK (size >= 0),
    hash bytea NOT NULL CHECK (octet_length(hash) = 32),
    key text CHECK (char_length(key) <= 500),
    purpose text NOT NULL CHECK (char_length(purpose) <= 500),
    keep_until date,
    at timestamptz NOT NULL,
    CONSTRAINT pk_file_object PRIMARY KEY (id),
    CONSTRAINT uq_file_object__org_key UNIQUE (org_id, id)
);
COMMENT ON COLUMN mlaa.file_object.id IS '파일 ID [DI-431]';
COMMENT ON COLUMN mlaa.file_object.org_id IS '조직(경계 칸 — 부모에서 복사, [방침 4])';
COMMENT ON COLUMN mlaa.file_object.by_id IS '올린 계정 [DI-432]';
COMMENT ON COLUMN mlaa.file_object.name IS '파일 이름 [DI-433]';
COMMENT ON COLUMN mlaa.file_object.type IS '파일 종류 [DI-434]';
COMMENT ON COLUMN mlaa.file_object.size IS '파일 크기 [DI-435]';
COMMENT ON COLUMN mlaa.file_object.hash IS '파일 해시 [DI-436]';
COMMENT ON COLUMN mlaa.file_object.key IS '객체 키 [DI-437]';
COMMENT ON COLUMN mlaa.file_object.purpose IS '파일 용도 [DI-438]';
COMMENT ON COLUMN mlaa.file_object.keep_until IS '파일 보관 기한 [DI-439]';
COMMENT ON COLUMN mlaa.file_object.at IS '올린 시각 [DI-440]';

-- LE-59 버전 파일 — 조직 경계: 조직 · 생애: 판 표 안
CREATE TABLE mlaa.version_file (
    rec_id uuid NOT NULL,
    ver integer NOT NULL CHECK (ver >= 1),
    file_id uuid NOT NULL,
    org_id uuid NOT NULL,
    CONSTRAINT pk_version_file PRIMARY KEY (rec_id, ver, file_id)
);
COMMENT ON COLUMN mlaa.version_file.rec_id IS '버전의 기록 [DI-144]';
COMMENT ON COLUMN mlaa.version_file.ver IS '버전 번호 [DI-145]';
COMMENT ON COLUMN mlaa.version_file.file_id IS '버전에 묶인 파일 [DI-441]';
COMMENT ON COLUMN mlaa.version_file.org_id IS '조직(경계 칸 — 부모에서 복사, [방침 4])';

-- LE-37 추적 링크 — 조직 경계: 조직 · 생애: 상태 기계
CREATE TABLE mlaa.trace_link (
    id uuid NOT NULL,
    org_id uuid NOT NULL,
    from_id uuid NOT NULL,
    to_id uuid,
    to_ver integer NOT NULL CHECK (to_ver >= 1),
    kind text NOT NULL CHECK (kind IN ('요구–WBS 연결', '근거', '대체', '만족', '근거 결정', '만듦', '시험함', '대응', '해결', '관련', '부름', '다룸', '포함', '확장', '출처', '기여', '드라이버 다룸', '드라이버', '소유', '보완', '본문 인용', '넘겨받은 확정본', '쓰는 조회', '보존 적용', '파기 실행', '검토 의존 범위', '방침 예외', '무결성 대상', '지키는 제약')),
    ended_at timestamptz,
    to_clause text CHECK (char_length(to_clause) <= 500),
    reason text CHECK (char_length(reason) <= 20000),
    to_pub_id uuid,
    verdict text CHECK (verdict IN ('적용', '근거 미확인 — 적용 안 함', '해당 없음')),
    from_item text CHECK (char_length(from_item) <= 500),
    from_ver integer CHECK (from_ver >= 1),
    to_item text CHECK (char_length(to_item) <= 500),
    reason_kind text CHECK (reason_kind IN ('릴리스 배정 이유', '등급 판단 이유')),
    CONSTRAINT pk_trace_link PRIMARY KEY (id)
);
COMMENT ON COLUMN mlaa.trace_link.id IS '추적 링크 ID [DI-314]';
COMMENT ON COLUMN mlaa.trace_link.org_id IS '조직(경계 칸 — 부모에서 복사, [방침 4])';
COMMENT ON COLUMN mlaa.trace_link.from_id IS '출발 기록 [DI-227]';
COMMENT ON COLUMN mlaa.trace_link.to_id IS '상대 기록 [DI-228]';
COMMENT ON COLUMN mlaa.trace_link.to_ver IS '상대 기록의 그때 버전 [DI-229]';
COMMENT ON COLUMN mlaa.trace_link.kind IS '추적 링크 종류 [DI-230]';
COMMENT ON COLUMN mlaa.trace_link.ended_at IS '추적 링크 끊은 시각 [DI-315]';
COMMENT ON COLUMN mlaa.trace_link.to_clause IS '대상 조항 [DI-349]';
COMMENT ON COLUMN mlaa.trace_link.reason IS '링크 이유 [DI-1092]';
COMMENT ON COLUMN mlaa.trace_link.to_pub_id IS '넘겨받은 확정본 [DI-1227]';
COMMENT ON COLUMN mlaa.trace_link.verdict IS '보존 적용 판정 [DI-1266]';
COMMENT ON COLUMN mlaa.trace_link.from_item IS '출발 줄 [DI-1317]';
COMMENT ON COLUMN mlaa.trace_link.from_ver IS '출발 기록의 그때 버전 [DI-1318]';
COMMENT ON COLUMN mlaa.trace_link.to_item IS '상대 줄 [DI-1319]';
COMMENT ON COLUMN mlaa.trace_link.reason_kind IS '이유 종류 [DI-1320]';

-- LE-38 변경 요청 — 조직 경계: 조직 · 생애: 상태 기계
CREATE TABLE mlaa.change_request (
    id uuid NOT NULL,
    org_id uuid NOT NULL,
    rejected_at timestamptz,
    acc_id uuid NOT NULL,
    conn_id uuid,
    guide_ver text CHECK (char_length(guide_ver) <= 500),
    origin text NOT NULL CHECK (origin IN ('웹', 'MCP', '서버 상태', '가져오기')),
    approval_id uuid,
    reason text CHECK (char_length(reason) <= 4000),
    at timestamptz NOT NULL,
    import_run_id uuid,
    project_id uuid NOT NULL,
    end_kind text CHECK (end_kind IN ('사람 심사', '회차 되돌리기에 따른 철회')),
    reject_reason text CHECK (char_length(reject_reason) <= 20000),
    apply_kind text CHECK (apply_kind IN ('제안 반영', '승인본 변경')),
    CONSTRAINT pk_change_request PRIMARY KEY (id),
    CONSTRAINT uq_change_request__org_key UNIQUE (org_id, id)
);
COMMENT ON COLUMN mlaa.change_request.id IS '변경 요청 ID [DI-233]';
COMMENT ON COLUMN mlaa.change_request.org_id IS '조직(경계 칸 — 부모에서 복사, [방침 4])';
COMMENT ON COLUMN mlaa.change_request.rejected_at IS '반려 시각 [DI-236]';
COMMENT ON COLUMN mlaa.change_request.acc_id IS '올린 구성원 계정 [DI-239]';
COMMENT ON COLUMN mlaa.change_request.conn_id IS '들어온 연결 [DI-240]';
COMMENT ON COLUMN mlaa.change_request.guide_ver IS '제안의 지침 버전 [DI-241]';
COMMENT ON COLUMN mlaa.change_request.origin IS '제안 출처 [DI-242]';
COMMENT ON COLUMN mlaa.change_request.approval_id IS '처리한 승인 [DI-243]';
COMMENT ON COLUMN mlaa.change_request.reason IS '변경 요청 이유 [DI-359]';
COMMENT ON COLUMN mlaa.change_request.at IS '낸 시각 [DI-360]';
COMMENT ON COLUMN mlaa.change_request.import_run_id IS '만든 가져오기 회차 [DI-1116]';
COMMENT ON COLUMN mlaa.change_request.project_id IS '변경 요청의 프로젝트 [DI-1150]';
COMMENT ON COLUMN mlaa.change_request.end_kind IS '변경 요청 끝 종류 [DI-1199]';
COMMENT ON COLUMN mlaa.change_request.reject_reason IS '반려 사유 [DI-1211]';
COMMENT ON COLUMN mlaa.change_request.apply_kind IS '반영 종류 [DI-1275]';

-- LE-39 변경 요청 칸 — 조직 경계: 조직 · 생애: 추가만
CREATE TABLE mlaa.change_request_field (
    cp_id uuid NOT NULL,
    target_id uuid NOT NULL,
    field text NOT NULL CHECK (char_length(field) BETWEEN 1 AND 200),
    org_id uuid NOT NULL,
    new_value text CHECK (char_length(new_value) <= 4000),
    CONSTRAINT pk_change_request_field PRIMARY KEY (cp_id, target_id, field)
);
COMMENT ON COLUMN mlaa.change_request_field.cp_id IS '칸의 변경 요청 [DI-245]';
COMMENT ON COLUMN mlaa.change_request_field.target_id IS '칸의 대상 기록 [DI-1149]';
COMMENT ON COLUMN mlaa.change_request_field.field IS '바뀌는 칸 [DI-246]';
COMMENT ON COLUMN mlaa.change_request_field.org_id IS '조직(경계 칸 — 부모에서 복사, [방침 4])';
COMMENT ON COLUMN mlaa.change_request_field.new_value IS '새 값 [DI-247]';

-- LE-160 변경 요청 대상 — 조직 경계: 조직 · 생애: 추가만
CREATE TABLE mlaa.change_request_target (
    cp_id uuid NOT NULL,
    target_id uuid NOT NULL,
    org_id uuid NOT NULL,
    seen_ver integer NOT NULL CHECK (seen_ver >= 1),
    CONSTRAINT pk_change_request_target PRIMARY KEY (cp_id, target_id)
);
COMMENT ON COLUMN mlaa.change_request_target.cp_id IS '대상의 변경 요청 [DI-1148]';
COMMENT ON COLUMN mlaa.change_request_target.target_id IS '대상 기록 [DI-234]';
COMMENT ON COLUMN mlaa.change_request_target.org_id IS '조직(경계 칸 — 부모에서 복사, [방침 4])';
COMMENT ON COLUMN mlaa.change_request_target.seen_ver IS '제안의 본 버전 [DI-235]';

-- LE-40 재확인 대상 — 조직 경계: 조직 · 생애: 상태 기계
CREATE TABLE mlaa.recheck_target (
    id uuid NOT NULL,
    org_id uuid NOT NULL,
    cause_rec_id uuid,
    cause_ver integer CHECK (cause_ver >= 1),
    cause_ans_id uuid,
    target_id uuid NOT NULL,
    target_ver integer NOT NULL CHECK (target_ver >= 1),
    via_kind text NOT NULL CHECK (via_kind IN ('요구–WBS 연결', '근거', '대체', '만족', '근거 결정', '만듦', '시험함', '대응', '해결', '관련', '부름', '다룸', '포함', '확장', '출처', '기여', '드라이버 다룸', '드라이버', '소유', '보완', '본문 인용', '넘겨받은 확정본', '쓰는 조회', '보존 적용', '파기 실행', '검토 의존 범위', '방침 예외', '무결성 대상', '지키는 제약')),
    close text CHECK (close IN ('갱신함', '영향 없음', '보류', '취소')),
    reason text CHECK (char_length(reason) <= 20000),
    by_id uuid,
    at timestamptz,
    target_item text CHECK (char_length(target_item) <= 500),
    fix_ver integer CHECK (fix_ver >= 1),
    fix_cp_id uuid,
    cause_item text CHECK (char_length(cause_item) <= 500),
    CONSTRAINT pk_recheck_target PRIMARY KEY (id)
);
COMMENT ON COLUMN mlaa.recheck_target.id IS '재확인 대상 ID [DI-249]';
COMMENT ON COLUMN mlaa.recheck_target.org_id IS '조직(경계 칸 — 부모에서 복사, [방침 4])';
COMMENT ON COLUMN mlaa.recheck_target.cause_rec_id IS '원인 기록 [DI-250]';
COMMENT ON COLUMN mlaa.recheck_target.cause_ver IS '원인 기록의 새 버전 [DI-251]';
COMMENT ON COLUMN mlaa.recheck_target.cause_ans_id IS '원인 답 기록 [DI-252]';
COMMENT ON COLUMN mlaa.recheck_target.target_id IS '영향받는 기록 [DI-253]';
COMMENT ON COLUMN mlaa.recheck_target.target_ver IS '기대던 버전 [DI-254]';
COMMENT ON COLUMN mlaa.recheck_target.via_kind IS '후보가 된 추적 링크 종류 [DI-255]';
COMMENT ON COLUMN mlaa.recheck_target.close IS '재확인 대상 해결 유형 [DI-256]';
COMMENT ON COLUMN mlaa.recheck_target.reason IS '영향 없음 이유 [DI-257]';
COMMENT ON COLUMN mlaa.recheck_target.by_id IS '닫은 계정 [DI-258]';
COMMENT ON COLUMN mlaa.recheck_target.at IS '닫은 시각 [DI-259]';
COMMENT ON COLUMN mlaa.recheck_target.target_item IS '재확인 대상 줄 [DI-417]';
COMMENT ON COLUMN mlaa.recheck_target.fix_ver IS '갱신한 버전 [DI-1224]';
COMMENT ON COLUMN mlaa.recheck_target.fix_cp_id IS '갱신한 변경 요청 [DI-1225]';
COMMENT ON COLUMN mlaa.recheck_target.cause_item IS '원인 조항 [DI-1226]';

-- LE-22 승인 도전값 — 조직 경계: 조직 · 생애: 상태 기계
CREATE TABLE mlaa.approval_challenge (
    id bytea NOT NULL CHECK (octet_length(id) BETWEEN 16 AND 64),
    org_id uuid NOT NULL,
    target_kind text NOT NULL CHECK (target_kind IN ('변경 요청', '요구', '역할 할당', '권한 역할', '조직 정책', '에이전트 연결', '기록(종류 무관)', '기준선', '가져오기 회차', '역할 할당 회수', '소유권 이전', '정본 전환', '주인 이메일 바꾸기', '인증 수단 복구', '소유자 계정 바꾸기', '확인 수단 추가·삭제', '복구 코드 다시 발급', '가져오기 회차 되돌리기', '복구 신고 기각', '현행 구조 확인', '탈퇴', '권리 요청 처리', '운영 제어', '조직 정지', '조직 정지 해제', '조직 상한', '조직 폐쇄', '조직 폐쇄 요청', '조직 폐쇄 취소', '고지 게시', '공개 승인', '종료 기준 예외', '테이블 구성')),
    target_id uuid,
    target_ver integer NOT NULL CHECK (target_ver >= 1),
    used_at timestamptz,
    issued_at timestamptz NOT NULL,
    digest bytea CHECK (octet_length(digest) = 32),
    requester_id uuid NOT NULL,
    scope uuid NOT NULL,
    CONSTRAINT pk_approval_challenge PRIMARY KEY (id),
    CONSTRAINT uq_approval_challenge__org_key UNIQUE (org_id, id)
);
COMMENT ON COLUMN mlaa.approval_challenge.id IS '도전값 [DI-121]';
COMMENT ON COLUMN mlaa.approval_challenge.org_id IS '조직(경계 칸 — 부모에서 복사, [방침 4])';
COMMENT ON COLUMN mlaa.approval_challenge.target_kind IS '승인 대상 종류 [DI-122]';
COMMENT ON COLUMN mlaa.approval_challenge.target_id IS '승인 대상 ID [DI-123]';
COMMENT ON COLUMN mlaa.approval_challenge.target_ver IS '승인 대상 버전 [DI-124]';
COMMENT ON COLUMN mlaa.approval_challenge.used_at IS '도전값 쓴 시각 [DI-125]';
COMMENT ON COLUMN mlaa.approval_challenge.issued_at IS '도전값 발급 시각 [DI-306]';
COMMENT ON COLUMN mlaa.approval_challenge.digest IS '요청 내용 지문 [DI-991]';
COMMENT ON COLUMN mlaa.approval_challenge.requester_id IS '도전값 요청자 [DI-992]';
COMMENT ON COLUMN mlaa.approval_challenge.scope IS '도전값 범위 [DI-1047]';

-- LE-23 승인 기록 — 조직 경계: 조직 · 생애: 추가만
CREATE TABLE mlaa.approval (
    id uuid NOT NULL,
    org_id uuid NOT NULL,
    challenge bytea NOT NULL CHECK (octet_length(challenge) BETWEEN 16 AND 64),
    link_id uuid NOT NULL,
    method text NOT NULL CHECK (method IN ('패스키(같은 패스키 재확인)')),
    screen_ver integer NOT NULL CHECK (screen_ver >= 1),
    self boolean NOT NULL,
    device text CHECK (char_length(device) <= 500),
    action_id text NOT NULL CHECK (action_id ~ '^P-[A-Z0-9-]+$'),
    basis_kind text NOT NULL CHECK (basis_kind IN ('할당', '지명')),
    basis_grant_id uuid,
    basis_role_id uuid,
    basis_judged_ver integer CHECK (basis_judged_ver >= 1),
    at timestamptz NOT NULL,
    reason text CHECK (char_length(reason) <= 20000),
    CONSTRAINT pk_approval PRIMARY KEY (id),
    CONSTRAINT uq_approval__org_key UNIQUE (org_id, id)
);
COMMENT ON COLUMN mlaa.approval.id IS '승인 ID [DI-126]';
COMMENT ON COLUMN mlaa.approval.org_id IS '조직(경계 칸 — 부모에서 복사, [방침 4])';
COMMENT ON COLUMN mlaa.approval.challenge IS '쓴 도전값 [DI-127]';
COMMENT ON COLUMN mlaa.approval.link_id IS '그때의 연결 기록 [DI-128]';
COMMENT ON COLUMN mlaa.approval.method IS '확인 방법 [DI-130]';
COMMENT ON COLUMN mlaa.approval.screen_ver IS '연 화면의 버전 [DI-131]';
COMMENT ON COLUMN mlaa.approval.self IS '자기 승인 표시 [DI-132]';
COMMENT ON COLUMN mlaa.approval.device IS '확인한 장치 종류 [DI-133]';
COMMENT ON COLUMN mlaa.approval.action_id IS '판정한 행위 [DI-963]';
COMMENT ON COLUMN mlaa.approval.basis_kind IS '승인 근거 종류 [DI-964]';
COMMENT ON COLUMN mlaa.approval.basis_grant_id IS '승인 근거 할당 [DI-965]';
COMMENT ON COLUMN mlaa.approval.basis_role_id IS '승인 근거 역할 [DI-966]';
COMMENT ON COLUMN mlaa.approval.basis_judged_ver IS '승인 근거 판정 버전 [DI-990]';
COMMENT ON COLUMN mlaa.approval.at IS '승인 시각 [DI-1038]';
COMMENT ON COLUMN mlaa.approval.reason IS '확인 근거 [DI-1097]';

-- LE-155 승인 사용 — 조직 경계: 조직 · 생애: 추가만
CREATE TABLE mlaa.approval_use (
    apr_id uuid NOT NULL,
    org_id uuid NOT NULL,
    action_id text NOT NULL CHECK (action_id ~ '^P-[A-Z0-9-]+$'),
    rq text NOT NULL CHECK (char_length(rq) BETWEEN 1 AND 200),
    target uuid,
    target_ver integer CHECK (target_ver >= 1),
    at timestamptz NOT NULL,
    CONSTRAINT pk_approval_use PRIMARY KEY (apr_id)
);
COMMENT ON COLUMN mlaa.approval_use.apr_id IS '사용한 승인 [DI-1041]';
COMMENT ON COLUMN mlaa.approval_use.org_id IS '조직(경계 칸 — 부모에서 복사, [방침 4])';
COMMENT ON COLUMN mlaa.approval_use.action_id IS '사용한 처리 행위 [DI-1042]';
COMMENT ON COLUMN mlaa.approval_use.rq IS '사용한 요청 ID [DI-1043]';
COMMENT ON COLUMN mlaa.approval_use.target IS '바뀐 대상 [DI-1044]';
COMMENT ON COLUMN mlaa.approval_use.target_ver IS '바뀐 대상 버전 [DI-1045]';
COMMENT ON COLUMN mlaa.approval_use.at IS '사용 시각 [DI-1046]';

-- LE-56 기준선 — 조직 경계: 조직 · 생애: 추가만
CREATE TABLE mlaa.baseline (
    id uuid NOT NULL,
    org_id uuid NOT NULL,
    project_id uuid NOT NULL,
    name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 200),
    description text CHECK (char_length(description) <= 20000),
    scope text NOT NULL CHECK (char_length(scope) <= 20000),
    by_id uuid NOT NULL,
    at timestamptz NOT NULL,
    approval_id uuid NOT NULL,
    calc_file uuid,
    calc_hash bytea CHECK (octet_length(calc_hash) = 32),
    view_file uuid,
    view_hash bytea CHECK (octet_length(view_hash) = 32),
    calc_ver text CHECK (char_length(calc_ver) <= 500),
    renderer_ver text CHECK (char_length(renderer_ver) <= 500),
    settings text CHECK (char_length(settings) <= 20000),
    calc_inputs_fp bytea CHECK (octet_length(calc_inputs_fp) = 32),
    kind text CHECK (kind IN ('일반 기준선', '기준 일정')),
    CONSTRAINT pk_baseline PRIMARY KEY (id),
    CONSTRAINT uq_baseline__org_key UNIQUE (org_id, id)
);
COMMENT ON COLUMN mlaa.baseline.id IS '기준선 ID [DI-419]';
COMMENT ON COLUMN mlaa.baseline.org_id IS '조직(경계 칸 — 부모에서 복사, [방침 4])';
COMMENT ON COLUMN mlaa.baseline.project_id IS '기준선의 프로젝트 [DI-420]';
COMMENT ON COLUMN mlaa.baseline.name IS '기준선 이름 [DI-421]';
COMMENT ON COLUMN mlaa.baseline.description IS '기준선 설명 [DI-422]';
COMMENT ON COLUMN mlaa.baseline.scope IS '기준선 범위 [DI-423]';
COMMENT ON COLUMN mlaa.baseline.by_id IS '기준선 만든 계정 [DI-424]';
COMMENT ON COLUMN mlaa.baseline.at IS '기준선 시각 [DI-425]';
COMMENT ON COLUMN mlaa.baseline.approval_id IS '기준선 승인 기록 [DI-936]';
COMMENT ON COLUMN mlaa.baseline.calc_file IS '기준선 계산 결과 파일 [DI-1100]';
COMMENT ON COLUMN mlaa.baseline.calc_hash IS '기준선 계산 결과 해시 [DI-1101]';
COMMENT ON COLUMN mlaa.baseline.view_file IS '기준선 표시 결과 파일 [DI-1102]';
COMMENT ON COLUMN mlaa.baseline.view_hash IS '기준선 표시 결과 해시 [DI-1103]';
COMMENT ON COLUMN mlaa.baseline.calc_ver IS '기준선 계산 방식 버전 [DI-1104]';
COMMENT ON COLUMN mlaa.baseline.renderer_ver IS '기준선 렌더러 버전 [DI-1105]';
COMMENT ON COLUMN mlaa.baseline.settings IS '기준선 적용 설정 [DI-1106]';
COMMENT ON COLUMN mlaa.baseline.calc_inputs_fp IS '기준선 계산 입력 지문 [DI-1110]';
COMMENT ON COLUMN mlaa.baseline.kind IS '기준선 종류 [DI-1375]';

-- LE-57 기준선 기록 — 조직 경계: 조직 · 생애: 추가만
CREATE TABLE mlaa.baseline_record (
    bsl_id uuid NOT NULL,
    rec uuid NOT NULL,
    org_id uuid NOT NULL,
    ver integer CHECK (ver >= 1),
    CONSTRAINT pk_baseline_record PRIMARY KEY (bsl_id, rec)
);
COMMENT ON COLUMN mlaa.baseline_record.bsl_id IS '줄의 기준선 [DI-427]';
COMMENT ON COLUMN mlaa.baseline_record.rec IS '기준선 안 기록 [DI-428]';
COMMENT ON COLUMN mlaa.baseline_record.org_id IS '조직(경계 칸 — 부모에서 복사, [방침 4])';
COMMENT ON COLUMN mlaa.baseline_record.ver IS '기준선 안 승인본 버전 [DI-429]';

-- ---------------------------------------------------------------- 외래 키
ALTER TABLE mlaa.access_role_version ADD CONSTRAINT fk_access_role_version__approval_3 FOREIGN KEY (approval_id) REFERENCES mlaa.approval (id);  -- REL-289 승인 기록이 조직 역할 버전을 승인한다
ALTER TABLE mlaa.role_grant ADD CONSTRAINT fk_role_grant__approval_6 FOREIGN KEY (org_id, approval_id) REFERENCES mlaa.approval (org_id, id);  -- REL-282 승인 기록이 역할 할당을 승인한다
ALTER TABLE mlaa.role_grant_revocation ADD CONSTRAINT fk_role_grant_revocation__approval_3 FOREIGN KEY (org_id, approval_id) REFERENCES mlaa.approval (org_id, id);  -- REL-283 승인 기록이 회수를 승인한다
ALTER TABLE mlaa.record ADD CONSTRAINT fk_record__project_1 FOREIGN KEY (org_id, project_id) REFERENCES mlaa.project (org_id, id);  -- REL-039 프로젝트가 기록을 담는다
ALTER TABLE mlaa.record ADD CONSTRAINT fk_record__account_2 FOREIGN KEY (org_id, trashed_by_id) REFERENCES mlaa.account (org_id, id);  -- REL-396 계정이 기록을 휴지통으로 옮긴다
ALTER TABLE mlaa.record ADD CONSTRAINT fk_record__organization_3 FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);  -- 조직 경계
ALTER TABLE mlaa.record_version ADD CONSTRAINT fk_record_version__record_1 FOREIGN KEY (org_id, rec_id) REFERENCES mlaa.record (org_id, id);  -- REL-040 기록이 버전을 쌓는다
ALTER TABLE mlaa.record_version ADD CONSTRAINT fk_record_version__change_request_2 FOREIGN KEY (org_id, proposal_id) REFERENCES mlaa.change_request (org_id, id);  -- REL-042 승인된 변경 요청이 버전 하나를 만든다
ALTER TABLE mlaa.record_version ADD CONSTRAINT fk_record_version__account_3 FOREIGN KEY (org_id, acc_id) REFERENCES mlaa.account (org_id, id);  -- REL-387 계정이 버전을 만든다(쓸 때 박음)
ALTER TABLE mlaa.record_version ADD CONSTRAINT fk_record_version__approval_4 FOREIGN KEY (org_id, approval_id) REFERENCES mlaa.approval (org_id, id);  -- REL-395 승인 기록이 기록 버전을 승인한다
ALTER TABLE mlaa.record_version ADD CONSTRAINT fk_record_version__organization_5 FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);  -- 조직 경계
ALTER TABLE mlaa.record_kind_rule ADD CONSTRAINT fk_record_kind_rule__project_1 FOREIGN KEY (org_id, project_id) REFERENCES mlaa.project (org_id, id);  -- REL-189 기록 종류 규칙의 번호 형식의 프로젝트
ALTER TABLE mlaa.record_kind_rule ADD CONSTRAINT fk_record_kind_rule__approval_2 FOREIGN KEY (org_id, canon_apr_id) REFERENCES mlaa.approval (org_id, id);  -- REL-310 정본 전환을 승인한 기록
ALTER TABLE mlaa.record_kind_rule ADD CONSTRAINT fk_record_kind_rule__organization_3 FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);  -- 조직 경계
ALTER TABLE mlaa.body_citation ADD CONSTRAINT fk_body_citation__record_version_1 FOREIGN KEY (org_id, rec_id, ver) REFERENCES mlaa.record_version (org_id, rec_id, ver);  -- REL-175 기록 버전이 본문 인용을 가진다
ALTER TABLE mlaa.body_citation ADD CONSTRAINT fk_body_citation__record_version_2 FOREIGN KEY (org_id, target_id, target_ver) REFERENCES mlaa.record_version (org_id, rec_id, ver);  -- REL-188 본문 인용이 인용 대상 기록의 그때 버전을 가리킨다
ALTER TABLE mlaa.body_citation ADD CONSTRAINT fk_body_citation__organization_3 FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);  -- 조직 경계
ALTER TABLE mlaa.file_object ADD CONSTRAINT fk_file_object__account_1 FOREIGN KEY (org_id, by_id) REFERENCES mlaa.account (org_id, id);  -- REL-187 파일의 올린 계정
ALTER TABLE mlaa.file_object ADD CONSTRAINT fk_file_object__organization_2 FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);  -- 조직 경계
ALTER TABLE mlaa.version_file ADD CONSTRAINT fk_version_file__record_version_1 FOREIGN KEY (org_id, rec_id, ver) REFERENCES mlaa.record_version (org_id, rec_id, ver);  -- REL-176 기록 버전이 파일을 묶는다
ALTER TABLE mlaa.version_file ADD CONSTRAINT fk_version_file__file_object_2 FOREIGN KEY (org_id, file_id) REFERENCES mlaa.file_object (org_id, id);  -- REL-177 파일이 여러 버전에 묶인다
ALTER TABLE mlaa.version_file ADD CONSTRAINT fk_version_file__organization_3 FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);  -- 조직 경계
ALTER TABLE mlaa.trace_link ADD CONSTRAINT fk_trace_link__record_1 FOREIGN KEY (org_id, from_id) REFERENCES mlaa.record (org_id, id);  -- REL-060 출발 기록이 추적 링크를 가진다
ALTER TABLE mlaa.trace_link ADD CONSTRAINT fk_trace_link__record_version_2 FOREIGN KEY (org_id, to_id, to_ver) REFERENCES mlaa.record_version (org_id, rec_id, ver);  -- REL-061 추적 링크가 상대 기록(그때 버전)을 가리킨다
ALTER TABLE mlaa.trace_link ADD CONSTRAINT fk_trace_link__record_version_3 FOREIGN KEY (org_id, from_id, from_ver) REFERENCES mlaa.record_version (org_id, rec_id, ver);  -- REL-372 출발 줄을 고른 추적 링크가 출발 기록의 그때 버전을 가리킨다(줄 ID 일치 검사)
ALTER TABLE mlaa.trace_link ADD CONSTRAINT fk_trace_link__organization_4 FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);  -- 조직 경계
ALTER TABLE mlaa.change_request ADD CONSTRAINT fk_change_request__account_1 FOREIGN KEY (org_id, acc_id) REFERENCES mlaa.account (org_id, id);  -- REL-063 구성원 계정이 변경 요청을 올린다(늘 — 쓸 때 박음)
ALTER TABLE mlaa.change_request ADD CONSTRAINT fk_change_request__approval_2 FOREIGN KEY (org_id, approval_id) REFERENCES mlaa.approval (org_id, id);  -- REL-065 승인 기록이 변경 요청을 처리한다
ALTER TABLE mlaa.change_request ADD CONSTRAINT fk_change_request__project_3 FOREIGN KEY (org_id, project_id) REFERENCES mlaa.project (org_id, id);  -- REL-344 프로젝트가 변경 요청을 가진다(묶음의 대상은 같은 프로젝트)
ALTER TABLE mlaa.change_request ADD CONSTRAINT fk_change_request__organization_4 FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);  -- 조직 경계
ALTER TABLE mlaa.change_request_field ADD CONSTRAINT fk_change_request_field__change_request_1 FOREIGN KEY (org_id, cp_id) REFERENCES mlaa.change_request (org_id, id);  -- REL-066 변경 요청이 바뀌는 칸을 가진다
ALTER TABLE mlaa.change_request_field ADD CONSTRAINT fk_change_request_field__record_2 FOREIGN KEY (org_id, target_id) REFERENCES mlaa.record (org_id, id);  -- REL-343 변경 요청 칸의 대상 기록(그 요청의 대상 줄 가운데 하나 — INV-185)
ALTER TABLE mlaa.change_request_field ADD CONSTRAINT fk_change_request_field__organization_3 FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);  -- 조직 경계
ALTER TABLE mlaa.change_request_target ADD CONSTRAINT fk_change_request_target__record_version_1 FOREIGN KEY (org_id, target_id, seen_ver) REFERENCES mlaa.record_version (org_id, rec_id, ver);  -- REL-062 변경 요청 대상이 대상 기록(본 버전)을 가리킨다
ALTER TABLE mlaa.change_request_target ADD CONSTRAINT fk_change_request_target__change_request_2 FOREIGN KEY (org_id, cp_id) REFERENCES mlaa.change_request (org_id, id);  -- REL-342 변경 요청이 대상 줄을 가진다(대상 하나짜리는 줄 하나)
ALTER TABLE mlaa.change_request_target ADD CONSTRAINT fk_change_request_target__organization_3 FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);  -- 조직 경계
ALTER TABLE mlaa.recheck_target ADD CONSTRAINT fk_recheck_target__record_version_1 FOREIGN KEY (org_id, cause_rec_id, cause_ver) REFERENCES mlaa.record_version (org_id, rec_id, ver);  -- REL-067 원인 기록의 새 버전이 재확인 대상을 낸다(배타)
ALTER TABLE mlaa.recheck_target ADD CONSTRAINT fk_recheck_target__record_version_2 FOREIGN KEY (org_id, target_id, target_ver) REFERENCES mlaa.record_version (org_id, rec_id, ver);  -- REL-069 재확인 대상이 다시 볼 기록(기대던 버전)을 가리킨다
ALTER TABLE mlaa.recheck_target ADD CONSTRAINT fk_recheck_target__account_3 FOREIGN KEY (org_id, by_id) REFERENCES mlaa.account (org_id, id);  -- REL-070 닫은 계정
ALTER TABLE mlaa.recheck_target ADD CONSTRAINT fk_recheck_target__change_request_4 FOREIGN KEY (org_id, fix_cp_id) REFERENCES mlaa.change_request (org_id, id);  -- REL-356 "갱신함"의 근거 변경 요청
ALTER TABLE mlaa.recheck_target ADD CONSTRAINT fk_recheck_target__organization_5 FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);  -- 조직 경계
ALTER TABLE mlaa.approval_challenge ADD CONSTRAINT fk_approval_challenge__account_1 FOREIGN KEY (org_id, requester_id) REFERENCES mlaa.account (org_id, id);  -- REL-302 계정이 도전값을 요청한다
ALTER TABLE mlaa.approval_challenge ADD CONSTRAINT fk_approval_challenge__organization_2 FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);  -- 조직 경계
ALTER TABLE mlaa.approval ADD CONSTRAINT fk_approval__approval_challenge_1 FOREIGN KEY (org_id, challenge) REFERENCES mlaa.approval_challenge (org_id, id);  -- REL-035 승인 기록이 도전값을 쓴다
ALTER TABLE mlaa.approval ADD CONSTRAINT fk_approval__account_link_2 FOREIGN KEY (org_id, link_id) REFERENCES mlaa.account_link (org_id, id);  -- REL-036 승인 기록이 그때의 연결을 남긴다
ALTER TABLE mlaa.approval ADD CONSTRAINT fk_approval__action_3 FOREIGN KEY (action_id) REFERENCES mlaa.action (id);  -- REL-286 승인이 판정한 행위
ALTER TABLE mlaa.approval ADD CONSTRAINT fk_approval__role_grant_4 FOREIGN KEY (org_id, basis_grant_id) REFERENCES mlaa.role_grant (org_id, id);  -- REL-287 승인의 근거 할당
ALTER TABLE mlaa.approval ADD CONSTRAINT fk_approval__organization_5 FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);  -- 조직 경계
ALTER TABLE mlaa.approval_use ADD CONSTRAINT fk_approval_use__approval_1 FOREIGN KEY (org_id, apr_id) REFERENCES mlaa.approval (org_id, id);  -- REL-324 승인 사용이 승인을 가리킨다(승인 하나 → 사용 하나)
ALTER TABLE mlaa.approval_use ADD CONSTRAINT fk_approval_use__action_2 FOREIGN KEY (action_id) REFERENCES mlaa.action (id);  -- REL-325 승인 사용의 처리 행위
ALTER TABLE mlaa.approval_use ADD CONSTRAINT fk_approval_use__organization_3 FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);  -- 조직 경계
ALTER TABLE mlaa.baseline ADD CONSTRAINT fk_baseline__project_1 FOREIGN KEY (org_id, project_id) REFERENCES mlaa.project (org_id, id);  -- REL-185 기준선의 기준선의 프로젝트
ALTER TABLE mlaa.baseline ADD CONSTRAINT fk_baseline__account_2 FOREIGN KEY (org_id, by_id) REFERENCES mlaa.account (org_id, id);  -- REL-186 기준선의 기준선 만든 계정
ALTER TABLE mlaa.baseline ADD CONSTRAINT fk_baseline__approval_3 FOREIGN KEY (org_id, approval_id) REFERENCES mlaa.approval (org_id, id);  -- REL-275 기준선의 기준선 승인 기록
ALTER TABLE mlaa.baseline ADD CONSTRAINT fk_baseline__organization_4 FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);  -- 조직 경계
ALTER TABLE mlaa.baseline_record ADD CONSTRAINT fk_baseline_record__baseline_1 FOREIGN KEY (org_id, bsl_id) REFERENCES mlaa.baseline (org_id, id);  -- REL-178 기준선이 기록을 묶는다
ALTER TABLE mlaa.baseline_record ADD CONSTRAINT fk_baseline_record__record_version_2 FOREIGN KEY (org_id, rec, ver) REFERENCES mlaa.record_version (org_id, rec_id, ver);  -- REL-179 기준선 기록이 그때 승인본 버전을 가리킨다
ALTER TABLE mlaa.baseline_record ADD CONSTRAINT fk_baseline_record__organization_3 FOREIGN KEY (org_id) REFERENCES mlaa.organization (id);  -- 조직 경계

-- ---------------------------------------------------------------- 색인(받치는 조회 정의를 옆에 적음)
CREATE INDEX ix_record__org_id_kind ON mlaa.record (org_id, kind);  -- 받치는 조회 8: Q-0023-01 · Q-0023-07 · Q-0023-10 · Q-0023-13 · Q-0048-14 · Q-0048-20
CREATE INDEX ix_record__org_id_project_id ON mlaa.record (org_id, project_id);  -- 받치는 조회 47: Q-0012-01 · Q-0012-02 · Q-0023-01 · Q-0023-07 · Q-0023-08 · Q-0023-09
CREATE INDEX ix_body_citation__org_id_target_id ON mlaa.body_citation (org_id, target_id);  -- 받치는 조회 1: Q-0023-15
CREATE INDEX ix_trace_link__org_id_from_id ON mlaa.trace_link (org_id, from_id);  -- 받치는 조회 2: Q-0023-05 · Q-0023-06
CREATE INDEX ix_trace_link__org_id_to_id ON mlaa.trace_link (org_id, to_id);  -- 받치는 조회 1: Q-0023-15
CREATE INDEX ix_trace_link__org_id_kind ON mlaa.trace_link (org_id, kind);  -- 받치는 조회 1: Q-0048-08
CREATE INDEX ix_recheck_target__org_id_cause_rec_id ON mlaa.recheck_target (org_id, cause_rec_id);  -- 받치는 조회 1: Q-0047-02
CREATE INDEX ix_recheck_target__org_id_target_id ON mlaa.recheck_target (org_id, target_id);  -- 받치는 조회 1: Q-0047-02
CREATE INDEX ix_recheck_target__org_id_close ON mlaa.recheck_target (org_id, close);  -- 받치는 조회 2: Q-0047-02 · Q-0047-03
CREATE INDEX ix_baseline__org_id_project_id ON mlaa.baseline (org_id, project_id);  -- 받치는 조회 1: Q-0023-11

-- ---------------------------------------------------------------- 권한 · 행 단위 격리
GRANT SELECT, INSERT, UPDATE ON mlaa.record TO mlaa_app;
GRANT SELECT ON mlaa.record TO mlaa_maintenance;
ALTER TABLE mlaa.record ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.record FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.record FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);
GRANT SELECT, INSERT, UPDATE ON mlaa.record_version TO mlaa_app;
GRANT SELECT ON mlaa.record_version TO mlaa_maintenance;
ALTER TABLE mlaa.record_version ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.record_version FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.record_version FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);
GRANT SELECT, INSERT, UPDATE ON mlaa.record_kind_rule TO mlaa_app;
GRANT SELECT ON mlaa.record_kind_rule TO mlaa_maintenance;
ALTER TABLE mlaa.record_kind_rule ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.record_kind_rule FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.record_kind_rule FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);
GRANT SELECT, INSERT, UPDATE ON mlaa.body_citation TO mlaa_app;
GRANT SELECT ON mlaa.body_citation TO mlaa_maintenance;
ALTER TABLE mlaa.body_citation ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.body_citation FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.body_citation FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);
GRANT SELECT, INSERT ON mlaa.file_object TO mlaa_app;  -- 추가만(고치기 · 지우기 권한 없음)
GRANT SELECT ON mlaa.file_object TO mlaa_maintenance;
ALTER TABLE mlaa.file_object ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.file_object FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.file_object FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);
GRANT SELECT, INSERT, UPDATE ON mlaa.version_file TO mlaa_app;
GRANT SELECT ON mlaa.version_file TO mlaa_maintenance;
ALTER TABLE mlaa.version_file ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.version_file FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.version_file FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);
GRANT SELECT, INSERT, UPDATE ON mlaa.trace_link TO mlaa_app;
GRANT SELECT ON mlaa.trace_link TO mlaa_maintenance;
ALTER TABLE mlaa.trace_link ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.trace_link FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.trace_link FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);
GRANT SELECT, INSERT, UPDATE ON mlaa.change_request TO mlaa_app;
GRANT SELECT ON mlaa.change_request TO mlaa_maintenance;
ALTER TABLE mlaa.change_request ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.change_request FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.change_request FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);
GRANT SELECT, INSERT ON mlaa.change_request_field TO mlaa_app;  -- 추가만(고치기 · 지우기 권한 없음)
GRANT SELECT ON mlaa.change_request_field TO mlaa_maintenance;
ALTER TABLE mlaa.change_request_field ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.change_request_field FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.change_request_field FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);
GRANT SELECT, INSERT ON mlaa.change_request_target TO mlaa_app;  -- 추가만(고치기 · 지우기 권한 없음)
GRANT SELECT ON mlaa.change_request_target TO mlaa_maintenance;
ALTER TABLE mlaa.change_request_target ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.change_request_target FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.change_request_target FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);
GRANT SELECT, INSERT, UPDATE ON mlaa.recheck_target TO mlaa_app;
GRANT SELECT ON mlaa.recheck_target TO mlaa_maintenance;
ALTER TABLE mlaa.recheck_target ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.recheck_target FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.recheck_target FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);
GRANT SELECT, INSERT, UPDATE ON mlaa.approval_challenge TO mlaa_app;
GRANT SELECT ON mlaa.approval_challenge TO mlaa_maintenance;
ALTER TABLE mlaa.approval_challenge ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.approval_challenge FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.approval_challenge FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);
GRANT SELECT, INSERT ON mlaa.approval TO mlaa_app;  -- 추가만(고치기 · 지우기 권한 없음)
GRANT SELECT ON mlaa.approval TO mlaa_maintenance;
ALTER TABLE mlaa.approval ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.approval FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.approval FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);
GRANT SELECT, INSERT ON mlaa.approval_use TO mlaa_app;  -- 추가만(고치기 · 지우기 권한 없음)
GRANT SELECT ON mlaa.approval_use TO mlaa_maintenance;
ALTER TABLE mlaa.approval_use ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.approval_use FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.approval_use FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);
GRANT SELECT, INSERT ON mlaa.baseline TO mlaa_app;  -- 추가만(고치기 · 지우기 권한 없음)
GRANT SELECT ON mlaa.baseline TO mlaa_maintenance;
ALTER TABLE mlaa.baseline ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.baseline FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.baseline FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);
GRANT SELECT, INSERT ON mlaa.baseline_record TO mlaa_app;  -- 추가만(고치기 · 지우기 권한 없음)
GRANT SELECT ON mlaa.baseline_record TO mlaa_maintenance;
ALTER TABLE mlaa.baseline_record ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.baseline_record FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.baseline_record FOR ALL TO mlaa_app, mlaa_maintenance USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);

-- ---------------------------------------------------------------- 손 SQL(hand-wave1.sql — 물리에서 더하는 표 · 뷰 · 트리거 · 부분 유일)
-- [방침 6] 기록 번호 발급 — 규칙(record_kind_rule)과 따로 둔 발급 표. 기록을 만들 때 이 줄만 잠근다(프로젝트 · 종류 안에서 번호는 다시 쓰지 않음)
CREATE TABLE mlaa.record_number_counter (
    project_id uuid NOT NULL,
    kind text NOT NULL,
    org_id uuid NOT NULL REFERENCES mlaa.organization (id),
    next_no integer NOT NULL DEFAULT 1 CHECK (next_no >= 1),
    CONSTRAINT pk_record_number_counter PRIMARY KEY (project_id, kind),
    CONSTRAINT fk_record_number_counter__rule FOREIGN KEY (project_id, kind) REFERENCES mlaa.record_kind_rule (project_id, kind)
);
GRANT SELECT, INSERT, UPDATE ON mlaa.record_number_counter TO mlaa_app;
GRANT SELECT ON mlaa.record_number_counter TO mlaa_maintenance;
ALTER TABLE mlaa.record_number_counter ENABLE ROW LEVEL SECURITY;
ALTER TABLE mlaa.record_number_counter FORCE ROW LEVEL SECURITY;
CREATE POLICY p_org ON mlaa.record_number_counter FOR ALL TO mlaa_app, mlaa_maintenance
    USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid) WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);

-- 기록: 프로젝트 · 종류 안에서 번호 유일 / 가져온 바깥 ID 유일 / 목록(Q-0023-01 — 프로젝트 · 종류, 휴지통 · 영구 삭제 빼고)
CREATE UNIQUE INDEX ux_record__project_kind_no ON mlaa.record (project_id, kind, no);
CREATE UNIQUE INDEX ux_record__ext ON mlaa.record (project_id, kind, ext_id) WHERE ext_id IS NOT NULL;
CREATE INDEX ix_record__live ON mlaa.record (org_id, project_id, kind) WHERE trashed_at IS NULL;
CREATE INDEX ix_record__trash ON mlaa.record (org_id, project_id, trashed_at) WHERE trashed_at IS NOT NULL AND purged_at IS NULL;  -- 휴지통 목록 · 영구 삭제 서버 처리(CMD-0023-12)

-- [방침 3] 휴지통 · 영구 삭제(INV-241 · 242): 옮긴 때와 옮긴 계정은 함께 · 영구 삭제는 휴지통에 있던 것만 · 영구 삭제 시각은 한 번만
ALTER TABLE mlaa.record ADD CONSTRAINT ck_record__trash_pair CHECK ((trashed_at IS NULL) = (trashed_by_id IS NULL));
ALTER TABLE mlaa.record ADD CONSTRAINT ck_record__purge_after_trash CHECK (purged_at IS NULL OR trashed_at IS NOT NULL);
CREATE TRIGGER tg_record__purged_once BEFORE UPDATE ON mlaa.record FOR EACH ROW EXECUTE FUNCTION mlaa.tg_write_once('purged_at');

-- 버전은 고치지 않는다(INV-12) — 예외는 셋(INV-143): ① 승인 근거 요지(빈 값 → 값) ② 직접 승인 기록(빈 값 → 값 — INV-240) ③ 묘비 비우기(영구 삭제된 기록의 본문 칸만 — INV-242)
CREATE FUNCTION mlaa.tg_record_version_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE
  tomb text[] := ARRAY['title', 'description', 'git_link', 'field_values'];
  once text[] := ARRAY['basis', 'approval_id'];
  o jsonb := to_jsonb(OLD);
  n jsonb := to_jsonb(NEW);
  c text;
  purged boolean;
  tomb_changed boolean := false;
BEGIN
  IF (o - tomb - once) IS DISTINCT FROM (n - tomb - once) THEN
    RAISE EXCEPTION 'record_version: 버전은 고치지 못합니다 — 고치면 새 버전' USING ERRCODE = '23514';
  END IF;
  FOREACH c IN ARRAY once LOOP
    IF o -> c IS DISTINCT FROM 'null'::jsonb AND o -> c IS DISTINCT FROM n -> c THEN
      RAISE EXCEPTION 'record_version.%: 한 번 적은 값은 고치지 못합니다', c USING ERRCODE = '23514';
    END IF;
  END LOOP;
  FOREACH c IN ARRAY tomb LOOP
    IF o -> c IS DISTINCT FROM n -> c THEN
      tomb_changed := true;
    END IF;
  END LOOP;
  IF tomb_changed THEN
    SELECT r.purged_at IS NOT NULL INTO purged FROM mlaa.record r WHERE r.id = NEW.rec_id;
    IF NOT coalesce(purged, false) OR NEW.title IS NOT NULL OR NEW.description IS NOT NULL OR NEW.git_link IS NOT NULL OR NEW.field_values <> '{}'::jsonb THEN
      RAISE EXCEPTION 'record_version: 본문 칸은 영구 삭제 처리에서 비울 때만 바뀝니다' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END $f$;
CREATE TRIGGER tg_record_version__guard BEFORE UPDATE ON mlaa.record_version FOR EACH ROW EXECUTE FUNCTION mlaa.tg_record_version_guard();

-- 넣을 때는 비울 수 없는 칸(묘비 때문에 NOT NULL을 두지 않은 셋)
CREATE TRIGGER tg_record_version__required BEFORE INSERT ON mlaa.record_version FOR EACH ROW EXECUTE FUNCTION mlaa.tg_required_on_insert('title');
CREATE TRIGGER tg_change_request_field__required BEFORE INSERT ON mlaa.change_request_field FOR EACH ROW EXECUTE FUNCTION mlaa.tg_required_on_insert('new_value');
CREATE TRIGGER tg_file_object__required BEFORE INSERT ON mlaa.file_object FOR EACH ROW EXECUTE FUNCTION mlaa.tg_required_on_insert('key');

-- 승인본(계산): 기록마다 가장 최근 승인 버전 — ① 직접 승인 칸 ② 승인된 변경 요청(반영 종류 승인본 변경)이 만든 버전. ③ 테이블 구성 승인의 효과는 물결 2
CREATE VIEW mlaa.v_record_approved WITH (security_invoker = true) AS
SELECT rv.org_id, rv.rec_id, max(rv.ver) AS approved_ver
FROM mlaa.record_version rv
LEFT JOIN mlaa.change_request cp ON cp.id = rv.proposal_id
WHERE rv.approval_id IS NOT NULL
   OR (cp.approval_id IS NOT NULL AND cp.apply_kind = '승인본 변경')
GROUP BY rv.org_id, rv.rec_id;
GRANT SELECT ON mlaa.v_record_approved TO mlaa_app;
CREATE INDEX ix_record_version__approved ON mlaa.record_version (org_id, rec_id, ver) WHERE approval_id IS NOT NULL;  -- 받치는 조회: Q-0023-01의 승인 표시 · Q-0023-13(기준선에 들어갈 승인본)
CREATE INDEX ix_record_version__proposal ON mlaa.record_version (proposal_id) WHERE proposal_id IS NOT NULL;

-- 추적 링크: 출발 · 상대에서 찾기(Q-0023-05 · 06 · 15, 영향 추적)
CREATE INDEX ix_trace_link__from ON mlaa.trace_link (org_id, from_id) WHERE ended_at IS NULL;
CREATE INDEX ix_trace_link__to ON mlaa.trace_link (org_id, to_id) WHERE ended_at IS NULL;
-- 재확인 대상: 열린 것(Q-0047-02) · 변경 요청: 프로젝트의 것(Q-0023-07)
CREATE INDEX ix_recheck_target__open ON mlaa.recheck_target (org_id, target_id) WHERE at IS NULL;
CREATE INDEX ix_change_request__project ON mlaa.change_request (org_id, project_id, at DESC);

-- 승인 도전값은 한 번만 쓴다(일회용) · 도전값 하나에 승인 하나
CREATE TRIGGER tg_approval_challenge__used_once BEFORE UPDATE ON mlaa.approval_challenge FOR EACH ROW EXECUTE FUNCTION mlaa.tg_write_once('used_at');
CREATE UNIQUE INDEX ux_approval__challenge ON mlaa.approval (challenge);

-- 앱 역할은 기록 줄에서 휴지통 칸만 고친다(종류 · 프로젝트 · 번호는 바뀌지 않고, 영구 삭제 시각은 유지 관리 역할만)
REVOKE UPDATE ON mlaa.record FROM mlaa_app;
GRANT UPDATE (trashed_at, trashed_by_id) ON mlaa.record TO mlaa_app;

-- 영구 삭제 서버 처리(mlaa_maintenance)의 권한 — 묘비 범위만(INV-242)
GRANT UPDATE (purged_at) ON mlaa.record TO mlaa_maintenance;
GRANT UPDATE (title, description, git_link, field_values) ON mlaa.record_version TO mlaa_maintenance;
GRANT UPDATE (new_value) ON mlaa.change_request_field TO mlaa_maintenance;
GRANT UPDATE (key) ON mlaa.file_object TO mlaa_maintenance;
GRANT INSERT ON mlaa.audit_log TO mlaa_maintenance;

-- 영구 삭제 대상 찾기 — 유지 관리 역할도 행 단위 격리 대상이라 조직 맥락 없이는 0줄이다. 이 함수가 조직을 넘어 (조직 ID, 기록 ID)만 돌려주고,
-- 처리는 조직마다 맥락을 걸어서 한다. 확정본 · 기준선이 가리키는지는 처리 안에서 다시 본다(INV-242).
CREATE FUNCTION mlaa.purge_candidates(p_retention interval) RETURNS TABLE (org_id uuid, record_id uuid) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = mlaa AS $f$
  SELECT r.org_id, r.id FROM mlaa.record r WHERE r.trashed_at IS NOT NULL AND r.purged_at IS NULL AND r.trashed_at + p_retention <= now()
$f$;
-- 이 함수는 주인(이전 역할 mlaa_migrator)의 권한으로 record를 읽는다. record는 FORCE라 주인도 행 단위 격리를 받고, p_org는 앱 · 유지 관리 역할에만 열려 있어
-- 주인에게 맞는 정책이 없으면 늘 0줄이다. 이 찾기에만 쓰는 읽기 정책을 주인 역할에 둔다 — 휴지통에 있고 아직 영구 삭제하지 않은 줄만(본문은 record_version에 있어 여기서는 안 읽힌다).
CREATE POLICY p_purge_scan ON mlaa.record FOR SELECT TO mlaa_migrator USING (trashed_at IS NOT NULL AND purged_at IS NULL);
REVOKE ALL ON FUNCTION mlaa.purge_candidates(interval) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION mlaa.purge_candidates(interval) TO mlaa_maintenance;
