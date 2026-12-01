-- 첫 서비스 관리자 설치 명령이 쓰는 값 — 할당 근거 「설치」 · 조직 밖 사건 종류 셋 · 근거 「설치」 할당은 운영 조직 안에서만.
-- 활성화 코드 출처는 바꾸지 않는다(설치가 내는 코드도 「연결 발급」 · 발급자 빈 값 — 첫 접속 흐름이 그대로 받는다).
-- 값 목록을 넓히기만 하므로 옛 줄은 그대로 맞는다. 한 파일 = 한 트랜잭션. V1 ~ V9는 고치지 않는다.
SET search_path = mlaa, public;

DO $do$
DECLARE def text;
BEGIN
  SELECT pg_get_constraintdef(oid) INTO def FROM pg_constraint
  WHERE conrelid = 'mlaa.role_grant'::regclass AND conname = 'role_grant_basis_kind_check';
  IF def IS NULL OR def NOT LIKE '%프로젝트 만든 사람%' THEN
    RAISE EXCEPTION 'role_grant_basis_kind_check가 예상과 다릅니다: %', def;
  END IF;
  SELECT pg_get_constraintdef(oid) INTO def FROM pg_constraint
  WHERE conrelid = 'mlaa.outside_event'::regclass AND conname = 'outside_event_kind_check';
  IF def IS NULL OR def NOT LIKE '%접근 권한 변경%' THEN
    RAISE EXCEPTION 'outside_event_kind_check가 예상과 다릅니다: %', def;
  END IF;
END $do$;

-- 할당 근거 종류 [DI-951] — 「설치」: 설치 명령이 운영 조직의 소유자 계정에 붙이는 주인 역할 · 서비스 관리자 계정에 붙이는 서비스 범위 역할(근거 할당 없음)
ALTER TABLE mlaa.role_grant DROP CONSTRAINT role_grant_basis_kind_check;
ALTER TABLE mlaa.role_grant ADD CONSTRAINT role_grant_basis_kind_check
  CHECK (basis_kind IN ('가입', '주인 넘기기', '명시 할당', '가입 — 첫 업무 계정', '프로젝트 만든 사람', '설치'));
-- 근거 「설치」 할당은 운영 조직 안에서만 — 고객 조직에는 설치가 없다
ALTER TABLE mlaa.role_grant ADD CONSTRAINT ck_role_grant__install_operator
  CHECK (basis_kind <> '설치' OR org_id = '00000000-0000-7000-8000-0000000000f0');

-- 사건 종류 [DI-277] — 설치 명령의 사건 셋(행위 ID · 서비스 관리자 칸은 비고, 근거 칸에 「설치 명령 · 환경 · 판」)
ALTER TABLE mlaa.outside_event DROP CONSTRAINT outside_event_kind_check;
ALTER TABLE mlaa.outside_event ADD CONSTRAINT outside_event_kind_check
  CHECK (kind IN ('가입 초대 발급', '가입 초대 회수', '로그인 실패(계정 모름)', '인증 수단 복구', '인증 수단 복구 보류', '인증 수단 복구 실패', '인증 수단 복구 신청', '인증 수단 복구 링크 다시 보냄', '복구 통지(재등록 허용)', '복구 통지(완료)', '본인 신청 아님 신고', '신고 기각 — 이어 감', '인증 수단 복구 링크 다시 보내기 거부', '복구 통지(접수 안내)', '복구 통지(보류)', '복구 통지(재개)', '복구 통지(완료 뒤 신고)', '복구 통지(관리자 판단 대기)', '소유권 이전 취소', '문제 보고 상태 바꿈', '문제 보고 답', '운영 제어 바꿈', '고지 문서 게시', '문의 통지', '권리 요청 처리', '권리 요청 결과 통지', '개인정보 파기', '조직 정지', '조직 정지 해제', '조직 상한 바꿈', '조직 폐쇄', '고지 변경 통지', '상한 알림', '연령 확인 접수', '가입 상한 닿음', '외부·인지 접수', '본인 확인', '가입 미완료 정리', '보존 적용', '보존 해제', '공개 승인', '공개 승인 철회', '고지 변경 통지 시작', '백업 파기 반영', '조직 삭제 미룸', '결과 대체 전달', '결과 전달 불가', '접근 권한 변경',
                  '운영 조직 준비', '첫 서비스 관리자 발급', '첫 서비스 관리자 링크 다시 보냄'));
