-- 칸 · 표 주석에 설계 근거(논리 자료 항목 번호 · 물리 방침 번호)를 단다 — 구조 · 제약 · 값은 바꾸지 않는다.
-- 근거는 설계에 이미 있는데 주석에 번호가 빠져, 설계와 DB를 견주는 검사가 「근거 없는 칸」으로 세던 것만 고친다.
-- 앞 변경 파일은 이미 적용된 DB가 있을 수 있어 고치지 않는다(고치면 변경 파일 검사값이 달라져 시동이 멈춘다). 한 파일 = 한 트랜잭션.
SET search_path = mlaa, public;

-- ① 물리 방침이 정한 기술 표(논리 엔티티 없음이 의도)
COMMENT ON TABLE mlaa.record_number_counter IS '기록 번호 발급 — 규칙과 따로 둔 발급 표. 기록을 만들 때 이 줄만 잠근다 [방침 6] 물리 전용';
COMMENT ON COLUMN mlaa.record_number_counter.org_id IS '조직(경계 칸 — 부모에서 복사, [방침 4])';
COMMENT ON COLUMN mlaa.record_number_counter.project_id IS '번호를 매기는 프로젝트 [방침 6]';
COMMENT ON COLUMN mlaa.record_number_counter.kind IS '번호를 매기는 기록 종류 [방침 6]';
COMMENT ON COLUMN mlaa.record_number_counter.next_no IS '다음 번호 [DI-451] — 규칙의 칸을 발급 표로 옮김 [방침 6]';

COMMENT ON TABLE mlaa.service_control_current IS '운영 제어의 지금 값 — 사건에서 계산되는 값을 저장해 둔 것. 사건을 넣는 같은 트랜잭션에서 고친다 [방침 7] 물리 전용';
COMMENT ON COLUMN mlaa.service_control_current.ctrl IS '운영 제어 이름 [방침 7]';
COMMENT ON COLUMN mlaa.service_control_current.ctrl_value IS '그 제어의 지금 값 — 마지막 사건의 값 [방침 7]';
COMMENT ON COLUMN mlaa.service_control_current.changed_event_id IS '지금 값을 만든 사건 [방침 7]';
COMMENT ON COLUMN mlaa.service_control_current.changed_at IS '지금 값이 된 때 [방침 7]';

COMMENT ON TABLE mlaa.rate_counter IS '보내기 제한의 셈 — 인증번호 보내기 · 로그인 시도의 창마다 수 [방침 17] 물리 전용';
COMMENT ON COLUMN mlaa.rate_counter.bucket IS '셈 묶음(무엇을 세나) [방침 17]';
COMMENT ON COLUMN mlaa.rate_counter.key_hash IS '세는 열쇠의 해시 — 출발지 · 주소를 서버 비밀로 해시한 값 [방침 17]';
COMMENT ON COLUMN mlaa.rate_counter.window_start IS '창이 시작한 때 [방침 17]';
COMMENT ON COLUMN mlaa.rate_counter.hits IS '그 창의 수 [방침 17]';

COMMENT ON TABLE mlaa.env_marker IS 'DB 환경 표지 — 한 줄(환경 이름 · 계정 ID · 정한 때). 기술 전용';

-- ② 자료 항목이 설계에 있는데 주석에 번호가 빠진 칸
COMMENT ON COLUMN mlaa.record.line_seq IS '다음 줄 ID [DI-1390] — 줄을 넣을 때마다 올리고 내리지 않는다';
COMMENT ON COLUMN mlaa.record_version.field_values IS '종류별 칸 값 묶음 [DI-156] — 기록 종류 정의로 검증 [방침 5]';
COMMENT ON COLUMN mlaa.trace_link.from_item IS '출발 줄 ID [DI-1317] — 출발 기록 안의 줄 하나가 가리킬 때 그 줄의 바뀌지 않는 ID(사람이 읽는 표시 번호가 아님)';
COMMENT ON COLUMN mlaa.trace_link.to_item IS '상대 줄 ID [DI-1319] — 상대 기록 안의 줄 하나를 가리킬 때 그 줄의 바뀌지 않는 ID(사람이 읽는 표시 번호가 아님)';
COMMENT ON COLUMN mlaa.trace_link.from_field IS '출발 칸 [DI-1389] — 칸이 가리켜서 생긴 연결(칸 참조)일 때 그 칸의 이름';
COMMENT ON COLUMN mlaa.approval.tcmp_id IS '승인한 테이블 구성 [DI-1340] — 대상 종류가 테이블 구성일 때만';
COMMENT ON COLUMN mlaa.acceptance_criterion.verify_methods IS '검증 방법 여럿 [DI-336] — 수용 기준 검증 방법을 줄의 배열 칸으로 둠';

-- ③ 화면 설계서 줄 표 여섯의 부모 키(다른 줄 표와 같은 번호)
COMMENT ON COLUMN mlaa.screen_item_line.rec_id IS '줄의 화면 설계서 [DI-144]';
COMMENT ON COLUMN mlaa.screen_item_line.ver IS '줄의 화면 설계서 버전 [DI-145]';
COMMENT ON COLUMN mlaa.screen_area_layout_line.rec_id IS '줄의 화면 설계서 [DI-144]';
COMMENT ON COLUMN mlaa.screen_area_layout_line.ver IS '줄의 화면 설계서 버전 [DI-145]';
COMMENT ON COLUMN mlaa.screen_action_line.rec_id IS '줄의 화면 설계서 [DI-144]';
COMMENT ON COLUMN mlaa.screen_action_line.ver IS '줄의 화면 설계서 버전 [DI-145]';
COMMENT ON COLUMN mlaa.screen_validation_line.rec_id IS '줄의 화면 설계서 [DI-144]';
COMMENT ON COLUMN mlaa.screen_validation_line.ver IS '줄의 화면 설계서 버전 [DI-145]';
COMMENT ON COLUMN mlaa.screen_role_diff_line.rec_id IS '줄의 화면 설계서 [DI-144]';
COMMENT ON COLUMN mlaa.screen_role_diff_line.ver IS '줄의 화면 설계서 버전 [DI-145]';
COMMENT ON COLUMN mlaa.screen_state_text_line.rec_id IS '줄의 화면 설계서 [DI-144]';
COMMENT ON COLUMN mlaa.screen_state_text_line.ver IS '줄의 화면 설계서 버전 [DI-145]';
