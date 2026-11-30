# 화면 생성 입력

- 원천: 정보 구조의 화면 번호·서비스 경로·접근·조회·주인 조회·쓰기 행위, 물리 화면 배정, 조회·쓰기 정의의 엔티티 사용 관계.
- 입력: front.json. 서비스 값만 보관한다. 개인 경로·검토 번호·내부 번호·근거 원문은 넣지 않는다.
- 계약 정본: ../../api/src/main/resources/openapi/mlaa.json의 x-mlaa-definition.
- 생성: pnpm gen:front. 재생성 대조: pnpm gen:front:check. 생성 도구 시험: pnpm test:front.
- 생성물: src/routes.ts, src/shared/api/queries.generated.ts, src/shared/api/invalidation.generated.ts, src/shared/config/route-guards.generated.ts, src/shared/config/screens.generated.ts.
- 시연 안내 · 기능 설명 생성: pnpm gen:tour. 재생성 대조: pnpm gen:tour:check. 생성 도구 시험: pnpm test:tour.
  - 입력: front.json(화면 줄), screen-plan.json(정보 구조의 첫 공개 화면 이름 · 묶음 — 설계 쪽 도구가 만든다, 손으로 고치지 않는다), tour.json(손 입력), tests/e2e/\*.spec.ts(흐름 · 단계 이름).
  - tour.json의 손 칸: 화면마다 feature(시연 안내에서 들어갈 기능 묶음) · try(눌러 볼 것 1~3줄) · notYet(아직 안 되는 것 0~3줄), 기능 묶음과 그 묶음을 여는 화면, 흐름 목록에서 뺄 시험 파일과 까닭. 화면을 더하거나 동작을 바꾼 커밋에서 그 화면 줄을 함께 고친다.
  - 검사(하나라도 걸리면 멈춤): 열린 화면의 손 칸 빠짐 · 열린 화면에 없는 손 칸 · 화면 계획에 없는 화면 · 없는 묶음을 가리킴 · 흐름 0 · 열린 묶음 0 · 화면 글의 금지 표기(화면 번호 · 정의 번호 · 내부 단계 말 · 주소 · 메일 · 인증번호 모양).
  - 생성물: src/shared/config/tour.generated.ts.
- 생성물은 손으로 고치지 않는다. 입력·계약·도구를 고친 뒤 다시 생성한다.
- 정의의 entities는 엔티티 서비스 코드다. 쓰기·읽기의 공통 엔티티로 새로 읽을 연산을 계산한다.
- 다중 연산을 가진 조회는 qOptions에서 operationId를 함께 고른다. 정의 없는 연산은 UNMAPPED_OPERATIONS에 남긴다.
- 단순 조회는 useQ(Q ID, SDK 매개변수)를 쓴다. 복합 조회·쓰기 조립·캐시 갱신은 features의 api, 입력 검증·표시 변환·화면 상태는 model이 맡는다.
- 활성화의 POST 읽기와 전체 쪽을 합친 기능 영역 목록은 api가 감싼다. 생성 SDK의 요청을 유지한다.
- 클라이언트 가드는 편의 판정이다. 서버가 호출마다 권한을 판정한다.
