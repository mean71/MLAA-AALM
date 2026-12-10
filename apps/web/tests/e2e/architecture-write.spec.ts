import { expect, test } from '@playwright/test';
import {
  activateMember,
  addVirtualAuthenticator,
  collectFailures,
  enterRequirements,
  issueMember,
  shot,
  signupOwnerAndLogin,
} from './helpers';

// 진짜 서버로 도는 줄 — 아키텍처 설계 쓰기 넷을 화면에서 끝까지 쓴다:
// 정의서 절 글(쓰기 → 해당 없음) · 컨테이너 요소 더하기/고치기 · 통신 관계 · 시나리오(드라이버 켜기)와 제약 ·
// 휴지통에 넣고 되살리기. 뷰의 그림 · 드라이버 표 · 정의서에 쓴 것이 보이는지 확인한다.

const ROLE = process.env.MLAA_E2E_MEMBER_ROLE ?? '조직 관리자';

test('아키텍처의 요소 · 관계 · 절 글 · 시나리오와 제약을 쓰고 화면에서 확인한다', async ({
  page,
  context,
  browser,
}) => {
  test.setTimeout(240_000);
  // 걸음 하나가 시험 시간을 통째로 쓰지 않게 — 누르기 · 고르기 · 적기마다 한도를 둔다
  context.setDefaultTimeout(20_000);
  const tag = String(Date.now());
  await addVirtualAuthenticator(context, page);
  await signupOwnerAndLogin(page, tag);
  const issued = await issueMember(page, tag, ROLE);

  const memberContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  memberContext.setDefaultTimeout(20_000);
  const member = await memberContext.newPage();
  await addVirtualAuthenticator(memberContext, member);
  await activateMember(member, issued, { standInForCheck: false });
  // 로그인 전의 401은 정상이라 활성화 뒤부터 센다
  const failures = collectFailures(member);

  await member.getByRole('button', { name: '프로젝트 만들기' }).click();
  await member.getByLabel('프로젝트 이름').fill(`아키텍처 쓰기 ${tag.slice(-6)}`);
  await member.getByRole('button', { name: '만들기', exact: true }).click();
  await enterRequirements(member);
  const projectId = new URL(member.url()).pathname.split('/')[2]!;
  const base = `/projects/${projectId}/architecture`;

  await test.step('정의서 — 글 절에 글을 쓰고, 다른 글 절은 해당 없음으로 정한다', async () => {
    await member.goto(`${base}?sec=1`);
    await member.getByRole('button', { name: '글 편집' }).click();
    const panel = member.getByRole('complementary', { name: /절 글 (쓰기|편집)/ });
    await panel.getByLabel('설명').fill('요구와 설계를 잇는 시스템이다');
    await shot(member, 'PG-DSN-01-D1');
    await panel.getByRole('button', { name: '저장' }).click();
    await expect(member.getByText('저장했습니다')).toBeVisible();
    await expect(member.getByText('요구와 설계를 잇는 시스템이다')).toBeVisible();

    await member.goto(`${base}?sec=4`);
    await member.getByRole('button', { name: '글 편집' }).click();
    const second = member.getByRole('complementary', { name: /절 글 (쓰기|편집)/ });
    await second.getByLabel('해당 없음(검토함)').check();
    await second.getByLabel('해당 없음의 까닭').fill('이 프로젝트에는 바깥 제약이 없다');
    await second.getByRole('button', { name: '저장' }).click();
    await expect(member.getByText('이 프로젝트에는 바깥 제약이 없다')).toBeVisible();
  });

  await test.step('컨테이너 뷰 — 종류를 고르고 그 종류의 칸만 적어 요소를 더한다', async () => {
    await member.goto(`${base}/views/container`);
    await member.getByRole('button', { name: '요소 더하기' }).first().click();
    const panel = member.getByRole('complementary', { name: '요소 더하기' });
    await panel.getByLabel('종류', { exact: true }).first().selectOption('컨테이너');
    await expect(panel.getByLabel('컨테이너 종류')).toBeVisible();
    await expect(panel.getByLabel('노드 종류')).toHaveCount(0);
    await panel.getByRole('button', { name: '저장' }).click();
    await expect(panel.getByText('이름을 적어 주세요')).toBeVisible();
    await panel.getByLabel('이름').fill('서버 앱');
    await panel.getByLabel('컨테이너 종류').selectOption('서버 앱');
    await shot(member, 'PG-DSN-02-D1');
    await panel.getByRole('button', { name: '저장' }).click();
    await expect(member.getByText('저장했습니다')).toBeVisible();
    await shot(member, 'arch-write-container');

    // 같은 이름은 저장 전에 막는다
    await member.getByRole('button', { name: '요소 더하기' }).first().click();
    const again = member.getByRole('complementary', { name: '요소 더하기' });
    await again.getByLabel('이름').fill('서버 앱');
    await again.getByLabel('컨테이너 종류').selectOption('웹 앱');
    await again.getByRole('button', { name: '저장' }).click();
    await expect(again.getByText('같은 이름의 요소가 있습니다')).toBeVisible();
    await again.getByLabel('이름').fill('화면 앱');
    await again.getByRole('button', { name: '저장' }).click();
    await expect(member.getByText('저장했습니다')).toBeVisible();
  });

  await test.step('통신 관계 — 출발 · 도착을 요소에서 고르고 주고받는 것을 적는다', async () => {
    await member.getByRole('button', { name: '관계 더하기' }).first().click();
    const panel = member.getByRole('complementary', { name: '관계 더하기' });
    await panel.getByLabel('출발').selectOption({ index: 1 });
    await panel.getByLabel('도착').selectOption({ index: 1 });
    await panel.getByLabel('주고받는 것').fill('요구 조회 요청');
    await panel.getByRole('button', { name: '저장' }).click();
    await expect(panel.getByText('출발과 도착이 같습니다')).toBeVisible();
    await panel.getByLabel('도착').selectOption({ index: 2 });
    await shot(member, 'PG-DSN-02-D2');
    await panel.getByRole('button', { name: '저장' }).click();
    await expect(member.getByText('저장했습니다')).toBeVisible();
  });

  await test.step('드라이버 — 시나리오(드라이버로 표시)와 제약을 더한다', async () => {
    await member.goto(`${base}/drivers`);
    await member.getByRole('button', { name: '시나리오 · 제약 더하기' }).click();
    const panel = member.getByRole('complementary', { name: /더하기 — 품질 속성 시나리오/ });
    await panel.getByLabel('이름').fill('목록이 빨리 뜬다');
    await panel.getByLabel('품질 속성', { exact: true }).fill('성능');
    await panel.getByLabel('자극', { exact: true }).fill('목록을 연다');
    await panel.getByLabel('응답', { exact: true }).fill('목록이 보인다');
    await panel.getByLabel(/^목표치\s*선택$/).fill('2');
    await panel.getByRole('button', { name: '저장' }).click();
    await expect(panel.getByText('목표치의 단위를 적어 주세요')).toBeVisible();
    await panel.getByLabel('단위').fill('초');
    await shot(member, 'PG-DSN-09-D1');
    await panel.getByRole('button', { name: '저장' }).click();
    await expect(member.getByText('저장했습니다')).toBeVisible();
    await expect(member.getByRole('table', { name: /시나리오/ })).toContainText('목록이 빨리 뜬다');

    await member.getByRole('tab', { name: '제약' }).click();
    await member.getByRole('button', { name: '시나리오 · 제약 더하기' }).click();
    await member.getByRole('radio', { name: '제약' }).check();
    const constraint = member.getByRole('complementary', { name: /더하기 — 제약/ });
    await constraint.getByLabel('이름').fill('한국어 화면');
    await constraint.getByLabel('종류').selectOption('조직');
    await constraint.getByLabel('설명').fill('모든 화면 글은 한국어로 쓴다');
    await constraint.getByRole('button', { name: '저장' }).click();
    await expect(member.getByText('저장했습니다')).toBeVisible();
    await shot(member, 'arch-write-drivers');
  });

  await test.step('휴지통에 넣고 되살리면 뷰에 다시 나온다', async () => {
    // 줄마다 있는 단추는 표 보기에 있다
    await member.goto(`${base}/views/container?mode=table`);
    await member.getByRole('button', { name: '화면 앱 삭제' }).click();
    await member.getByRole('button', { name: '휴지통으로 옮기기' }).click();
    await expect(member.getByRole('button', { name: '화면 앱 편집' })).toHaveCount(0);
    await member.getByRole('button', { name: /^휴지통/ }).click();
    await member.getByRole('button', { name: /복원/ }).first().click();
    await expect(member.getByText('복원했습니다')).toBeVisible();
    await member.getByRole('button', { name: '휴지통 닫기' }).click();
    await expect(member.getByRole('button', { name: '화면 앱 편집' })).toBeVisible();
  });

  await test.step('기술 스택 — 기술이 빈 앱에 「미정」, 적으면 카드에 나온다', async () => {
    await member.goto(`${base}/stack`);
    const card = member.getByRole('region', { name: '앱 서버 앱' });
    await expect(card).toContainText('미정');
    await member.getByLabel('빠진 것만').selectOption('기술이 빈 요소만');
    await card.getByRole('button', { name: '서버 앱 기술 적기' }).click();
    const panel = member.getByRole('complementary', { name: '요소 편집' });
    await panel.getByLabel('기술', { exact: false }).fill('Spring Boot');
    await panel.getByRole('button', { name: '저장' }).click();
    await expect(member.getByText('저장했습니다')).toBeVisible();
    await member.getByLabel('빠진 것만').selectOption('전부');
    await expect(card).toContainText('Spring Boot');
    await shot(member, 'arch-write-stack');
  });

  await test.step('코드 구조 — 컨테이너를 고르면 나무가, 의존 규칙 탭에는 허용 의존 표가 보인다', async () => {
    await member.goto(`${base}/structure`);
    await member.getByRole('combobox', { name: /^컨테이너/ }).selectOption({ label: '서버 앱' });
    await expect(member.getByRole('table', { name: '패키지 구조 트리' })).toContainText('서버 앱');
    await shot(member, 'PG-DSN-03-T1');
    await member.getByRole('tab', { name: '의존 규칙' }).click();
    await expect(member.getByRole('table', { name: '허용 의존 표' })).toContainText(
      '허용 의존이 아직 없습니다',
    );
    await shot(member, 'PG-DSN-03-T3');
  });

  expect(failures).toEqual([]);
  await memberContext.close();
});
