-- 인증번호 서비스 전체 하루 상한 — 운영 제어 값 하나(「인증번호 하루 상한」)와 닿았을 때의 조직 밖 사건 종류 하나(「인증번호 상한 닿음」).
-- 출발지 · 주소마다의 제한을 넘지 않고 여러 출발지에서 남의 주소로 인증번호를 쌓는 것을 하루 총량으로 막는다. 닿으면 그날 가입 번호를 보내지 않고 가입 문은 「초대만」으로 답한다.
-- 값 목록을 넓히기만 하므로 옛 줄 · 직전 앱 판은 그대로 맞는다. 기본값(사건 · 지금 값)은 제품 기준 자료 반복 파일이 넣는다. 한 파일 = 한 트랜잭션. V1 ~ V11은 고치지 않는다.
SET search_path = mlaa, public;

DO $do$
DECLARE def text;
BEGIN
  SELECT pg_get_constraintdef(oid) INTO def FROM pg_constraint
  WHERE conrelid = 'mlaa.outside_event'::regclass AND conname = 'outside_event_kind_check';
  IF def IS NULL OR def NOT LIKE '%첫 서비스 관리자 링크 다시 보냄%' THEN
    RAISE EXCEPTION 'outside_event_kind_check가 예상과 다릅니다: %', def;
  END IF;
  SELECT pg_get_constraintdef(oid) INTO def FROM pg_constraint
  WHERE conrelid = 'mlaa.outside_event'::regclass AND conname = 'outside_event_ctrl_check';
  IF def IS NULL OR def NOT LIKE '%일반 메일%' THEN
    RAISE EXCEPTION 'outside_event_ctrl_check가 예상과 다릅니다: %', def;
  END IF;
  SELECT pg_get_constraintdef(oid) INTO def FROM pg_constraint
  WHERE conrelid = 'mlaa.service_control_current'::regclass AND conname = 'service_control_current_ctrl_check';
  IF def IS NULL OR def NOT LIKE '%일반 메일%' THEN
    RAISE EXCEPTION 'service_control_current_ctrl_check가 예상과 다릅니다: %', def;
  END IF;
END $do$;

-- 사건 종류 — 「인증번호 상한 닿음」: 그날 서비스 전체의 가입 인증번호가 상한을 넘은 때(행위 칸 = 인증번호 받기, 운영자 칸은 비움)
ALTER TABLE mlaa.outside_event DROP CONSTRAINT outside_event_kind_check;
ALTER TABLE mlaa.outside_event ADD CONSTRAINT outside_event_kind_check
  CHECK (kind IN ('가입 초대 발급', '가입 초대 회수', '로그인 실패(계정 모름)', '인증 수단 복구', '인증 수단 복구 보류', '인증 수단 복구 실패', '인증 수단 복구 신청', '인증 수단 복구 링크 다시 보냄', '복구 통지(재등록 허용)', '복구 통지(완료)', '본인 신청 아님 신고', '신고 기각 — 이어 감', '인증 수단 복구 링크 다시 보내기 거부', '복구 통지(접수 안내)', '복구 통지(보류)', '복구 통지(재개)', '복구 통지(완료 뒤 신고)', '복구 통지(관리자 판단 대기)', '소유권 이전 취소', '문제 보고 상태 바꿈', '문제 보고 답', '운영 제어 바꿈', '고지 문서 게시', '문의 통지', '권리 요청 처리', '권리 요청 결과 통지', '개인정보 파기', '조직 정지', '조직 정지 해제', '조직 상한 바꿈', '조직 폐쇄', '고지 변경 통지', '상한 알림', '연령 확인 접수', '가입 상한 닿음', '외부·인지 접수', '본인 확인', '가입 미완료 정리', '보존 적용', '보존 해제', '공개 승인', '공개 승인 철회', '고지 변경 통지 시작', '백업 파기 반영', '조직 삭제 미룸', '결과 대체 전달', '결과 전달 불가', '접근 권한 변경',
                  '운영 조직 준비', '첫 서비스 관리자 발급', '첫 서비스 관리자 링크 다시 보냄',
                  '인증번호 상한 닿음'));

-- 운영 제어 — 「인증번호 하루 상한」: 서비스 날짜(한국 시각) 하루에 보내는 가입 인증번호 수의 상한
ALTER TABLE mlaa.outside_event DROP CONSTRAINT outside_event_ctrl_check;
ALTER TABLE mlaa.outside_event ADD CONSTRAINT outside_event_ctrl_check
  CHECK (ctrl IN ('가입 문', '하루 가입 상한', '신규 초대', '일반 메일', '인증번호 하루 상한'));
ALTER TABLE mlaa.service_control_current DROP CONSTRAINT service_control_current_ctrl_check;
ALTER TABLE mlaa.service_control_current ADD CONSTRAINT service_control_current_ctrl_check
  CHECK (ctrl IN ('가입 문', '하루 가입 상한', '신규 초대', '일반 메일', '인증번호 하루 상한'));
