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
- 화면 설계 항목 ↔ 구현 대조: pnpm check:design-ids(pnpm check에 이어짐). 검사 도구 시험: pnpm test:design-ids.
  - 입력: screen-items.json(손 입력), front.json(열린 화면 줄), src의 소스.
  - 구현 요소에 다는 속성: data-design-id="<화면 ID>:<항목 ID>". 공통 틀의 항목은 "<틀>:<항목 ID>"(틀: head 공개 머리 · foot 공개 바닥 · auth 인증 옆 판 — 목록의 frames). 단계마다 화면이 바뀌면 단계 표에 같은 꼴의 글자로 둔다(검사는 소스의 그 꼴 글자를 모두 읽는다).
  - screen-items.json: 설계 화면마다 id · route(그 화면이 그려지는 열린 화면 ID) · name · items. 항목마다 id · name · type은 화면 설계 정본에서 뽑고, 손으로 고치는 칸은 status(구현 · 서버 없음 · 미룸) · why(서버 없음 · 미룸의 까닭과 그동안 화면에 보이는 모양) · frame(공통 틀 항목이면 틀 이름).
  - 뽑기: node scripts/check-design-ids.mjs --design <화면 설계 screens 폴더> --write --add <설계 화면 ID>=<열린 화면 ID>. 새 화면 · 새 항목은 status가 빈 채로 들어가 검사가 멈춘다 — 손으로 판정한다. 이미 있는 항목의 판정 · 까닭 · 틀은 남고, 이름 · 유형은 설계대로 고쳐지고, 설계에서 없어진 항목은 빠진다.
  - 대조만: node scripts/check-design-ids.mjs --design <화면 설계 screens 폴더> — 설계 정본과 목록이 다르면 다른 줄을 보이고 멈춘다.
  - 검사(하나라도 걸리면 멈춤): 「구현」 항목이 소스에 없음 · 소스에 달린 ID가 목록에 없음 · 판정이 셋 밖이거나 빔 · 서버 없음 · 미룸에 까닭 없음 · 열린 화면에 없는 route · 겹친 화면 · 항목 · 없는 틀 · 꼴이 다른 data-design-id · 금지 표기. 목록이 없는 열린 화면은 수만 보인다.
  - front.json에 넣지 않은 까닭: front.json은 설계 쪽 도구가 통째로 다시 쓰는 기계 입력이고, 판정은 구현 쪽 손 판단이다.
- 생성물은 손으로 고치지 않는다. 입력·계약·도구를 고친 뒤 다시 생성한다.
- 정의의 entities는 엔티티 서비스 코드다. 쓰기·읽기의 공통 엔티티로 새로 읽을 연산을 계산한다.
- 다중 연산을 가진 조회는 qOptions에서 operationId를 함께 고른다. 정의 없는 연산은 UNMAPPED_OPERATIONS에 남긴다.
- 단순 조회는 useQ(Q ID, SDK 매개변수)를 쓴다. 복합 조회·쓰기 조립·캐시 갱신은 features의 api, 입력 검증·표시 변환·화면 상태는 model이 맡는다.
- 활성화의 POST 읽기와 전체 쪽을 합친 기능 영역 목록은 api가 감싼다. 생성 SDK의 요청을 유지한다.
- 클라이언트 가드는 편의 판정이다. 서버가 호출마다 권한을 판정한다.

## 기록 쓰기 공통 틀 — 모듈이 받아 쓰는 법

공통 부품은 `src/features/foundation/records`의 index에서만 가져온다. 본보기는 설계의 인터페이스 화면(`src/features/design/interfaces`의 api-screen · api-write)이다.

- 화면 정의(KindScreen) 하나를 만든다. 칸 키 · 형 · 글자 수 · 꼭 있어야 하는지는 서버의 종류 정의와 같게 둔다.
  - 칸 형: text(여러 줄이면 multiline) · code(options) · code-list · id(고를 거리는 choices로) · boolean · integer · date. max · pattern(정규식과 까닭) · hint · readOnly를 칸에 둔다.
  - 다른 기록을 가리키는 칸은 format으로 이름표 글을 만든다. 줄 배열이 「다른 기록 고르기」면 pick으로 그 칸을 적는다.
  - data-design-id는 칸의 designId로 단다.
- 편집: RecordEditor를 옆 패널로 둔다(창을 띄우지 않는다). 꼭 있어야 하는 칸에는 표시를 하지 않고, 아닌 칸에만 「선택」이 붙는다.
  - 만들기는 createRecord, 고치기는 saveRecord(base_version과 열 때의 모습을 넘긴다). 저장 뒤 useRecordWriteRefresh로 목록 · 상세를 다시 읽는다.
  - 고치기에는 readLatest(readLatestRecord)를 넘긴다. 서버가 409(version_conflict)로 거부하면 틀이 지금 판을 다시 읽어 달라진 칸을 보이고, 「다시 읽기」나 「내 것 다시 적용」을 고르게 한다. 다시 적용한 뒤에도 저장은 사람이 누른다.
  - 바뀐 것이 있으면 「바뀐 것 있음」이 보이고, 닫기 · 취소는 그 자리에서 한 번 묻는다. 서버의 칸 오류(422)는 그 칸 아래에 보인다.
  - 형마다의 기본 입력으로 못 고르는 칸(두 단계 고름 등)은 fieldInputs에 칸 키로 입력을 끼운다. 값 · 검사 · 저장은 틀이 그대로 맡고, 끼운 입력은 받은 field로 칸 이름 · 「선택」(꼭 있어야 하는 칸이 아닐 때만) · 오류 글 · data-design-id를 스스로 그린다. 넘기지 않은 칸은 기본 입력이다.
- 버전 비교: RecordVersionDiff에 같은 화면 정의를 넘긴다. 이력 패널(RecordHistoryPanel)에 screen을 넘기면 버전 탭이 이것으로 바뀐다.
- 휴지통: 지우기 확인은 TrashConfirm(여러 개를 골라도 한 번), 휴지통 보기는 TrashList(kind · label). 승인된 적 없는 기록은 휴지통으로 가고 복원할 수 있다. 승인된 기록은 「범위에서 빼기」 버전이 되므로 종류에 상태 칸이 있어야 한다.
- 목록: RecordListFrame의 조건 줄을 그대로 쓰고, 묶기가 필요하면 grouping과 useGroupFolding을 넘긴다. 쪽 나누기는 그대로 남는다.
- 다 붙이면 screen-items.json의 그 화면 항목 판정을 고치고, 흐름 시험 하나로 만들기부터 되살리기까지 잇는다(본보기: tests/e2e/interfaces-write.spec.ts).
