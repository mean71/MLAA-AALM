# 화면 생성 입력

- 원천: 정보 구조의 화면 번호·서비스 경로·접근·조회·주인 조회·쓰기 행위, 물리 화면 배정, 조회·쓰기 정의의 엔티티 사용 관계.
- 입력: front.json. 서비스 값만 보관한다. 개인 경로·검토 번호·내부 번호·근거 원문은 넣지 않는다.
- 계약 정본: ../../api/src/main/resources/openapi/mlaa.json의 x-mlaa-definition.
- 생성: pnpm gen:front. 재생성 대조: pnpm gen:front:check. 생성 도구 시험: pnpm test:front.
- 생성물: src/routes.ts, src/shared/api/queries.generated.ts, src/shared/api/invalidation.generated.ts, src/shared/config/route-guards.generated.ts, src/shared/config/screens.generated.ts.
- 생성물은 손으로 고치지 않는다. 입력·계약·도구를 고친 뒤 다시 생성한다.
- 정의의 entities는 엔티티 서비스 코드다. 쓰기·읽기의 공통 엔티티로 새로 읽을 연산을 계산한다.
- 다중 연산을 가진 조회는 qOptions에서 operationId를 함께 고른다. 정의 없는 연산은 UNMAPPED_OPERATIONS에 남긴다.
- 단순 조회는 useQ(Q ID, SDK 매개변수)를 쓴다. 복합 조회·쓰기 조립·캐시 갱신은 features의 api, 입력 검증·표시 변환·화면 상태는 model이 맡는다.
- 활성화의 POST 읽기와 전체 쪽을 합친 기능 영역 목록은 api가 감싼다. 생성 SDK의 요청을 유지한다.
- 클라이언트 가드는 편의 판정이다. 서버가 호출마다 권한을 판정한다.
