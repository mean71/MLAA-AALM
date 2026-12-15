import { expect, test, type Page } from '@playwright/test';
import {
  activateMember,
  addVirtualAuthenticator,
  issueMember,
  shot,
  signupOwnerAndLogin,
} from './helpers';

// 에이전트 패널 — 넓은 화면 첫 방문 열림 · 기반 자료 묶음(지금 시작할 수 있는 일 · 내 차례) · 폭 구간마다 모양
// (넓음 붙박이 → 데스크톱 · 태블릿 덮개 → 휴대폰 전체 폭 시트). 다크 테마로 네 폭 사진을 남긴다.

// 붙박이일 때는 영역(region), 덮개 · 시트일 때는 대화 상자(dialog)다
const panel = (page: Page) =>
  page
    .getByRole('region', { name: '에이전트', exact: true })
    .or(page.getByRole('dialog', { name: '에이전트', exact: true }));
const opener = (page: Page) => page.getByRole('button', { name: '에이전트 패널', exact: true });

test('에이전트 패널은 넓은 화면에서 처음부터 열려 차례 자료를 보이고, 폭마다 모양을 바꾼다', async ({
  page,
  context,
  browser,
}) => {
  test.setTimeout(240_000);
  const tag = String(Date.now());
  await addVirtualAuthenticator(context, page);
  await signupOwnerAndLogin(page, tag);
  const issued = await issueMember(page, tag, process.env.MLAA_E2E_MEMBER_ROLE ?? '조직 관리자');
  const own = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    colorScheme: 'dark',
  });
  const member = await own.newPage();
  await addVirtualAuthenticator(own, member);
  await activateMember(member, issued, { standInForCheck: false });

  // 처음 들어온 넓은 화면 — 누르지 않아도 열려 있다
  await expect(opener(member)).toHaveAttribute('aria-expanded', 'true');
  await expect(panel(member)).toBeVisible();

  await member.getByRole('button', { name: '프로젝트 만들기' }).click();
  await member.getByLabel('프로젝트 이름').fill(`패널 ${tag.slice(-6)}`);
  await member.getByRole('button', { name: '만들기', exact: true }).click();
  await member.waitForURL(/\/projects\/[0-9a-f-]{36}/);
  const project = member.url().replace(/(\/projects\/[0-9a-f-]{36}).*/, '$1');

  // 작업 하나 — 앞 작업이 없으니 지금 시작할 수 있는 일에 든다
  await member.goto(project + '/work');
  await member.getByRole('button', { name: '작업 더하기' }).click();
  const card = member.getByRole('region', { name: '새 작업' });
  await card.getByLabel('작업 이름').fill('주문 목록 화면');
  await card.getByLabel('완료 기준').fill('주문을 날짜 차례로 본다');
  await card.getByRole('button', { name: '저장' }).click();
  await expect(member.getByRole('link', { name: '주문 목록 화면' }).first()).toBeVisible();

  await member.goto(project);
  const shown = panel(member);
  await expect(shown).toBeVisible();
  const ready = shown.getByRole('table', { name: '지금 시작할 수 있는 일' });
  await expect(ready.getByRole('link', { name: '주문 목록 화면' })).toHaveAttribute(
    'href',
    /\/work\/[0-9a-f-]{36}$/,
  );
  await expect(shown.getByText('준비된 일 있음 — 1')).toBeVisible();
  await expect(shown.getByText(/^기준 /)).toBeVisible();
  // 연결이 아직 없다 — 무엇이 되는지와 세 단계, 연결하는 법으로 가는 길. 짓지 않은 자리(대화 · 역할 · 모델)는 없다
  await expect(shown.getByRole('list', { name: '연결하는 차례' }).getByRole('listitem')).toHaveText(
    ['연결 주소 복사', 'AI 도구에 등록', '브라우저에서 허락'],
  );
  await expect(shown.getByRole('link', { name: '연결하는 법' })).toHaveAttribute(
    'href',
    /\/settings\?tab=agents$/,
  );
  await expect(shown).not.toContainText('모델');
  await shown.getByRole('button', { name: /^내 차례/ }).click();
  await expect(shown.getByRole('table', { name: '답할 결정 요청' })).toBeVisible();
  await expect(shown.getByText('답할 결정 요청이 없습니다')).toBeVisible();

  // 넓음 — 붙박이 카드(틀 색 그라데이션 · 모서리), 접으면 아이콘 줄
  const box = await shown.boundingBox();
  expect(Math.round(box!.x + box!.width)).toBe(1440);
  await expect(shown).toHaveCSS('background-image', /linear-gradient/);
  await expect(shown).not.toHaveCSS('border-top-left-radius', '0px');
  await shot(member, 'PG-COM-22-1440');
  await shown.getByRole('button', { name: '에이전트 패널 접기', exact: true }).click();
  const rail = member.locator('.shell-agent-rail');
  await expect(rail).toHaveCSS('width', '60px');
  await expect(rail.getByRole('button', { name: '에이전트 패널 펴기', exact: true })).toHaveText(
    '',
  );
  await shot(member, 'PG-COM-22-1440-접힘');
  await rail.getByRole('button', { name: '에이전트 패널 펴기', exact: true }).click();
  await expect(shown).toBeVisible();

  // 데스크톱 · 태블릿 — 본문을 밀지 않는 덮개
  for (const width of [1024, 768]) {
    await member.setViewportSize({ width, height: 900 });
    await expect(shown).toBeVisible();
    await expect(shown).toHaveCSS('position', 'absolute');
    await shot(member, 'PG-COM-22-' + width);
  }

  // 휴대폰 — 전체 폭 시트, 접기 없이 닫기만
  await member.setViewportSize({ width: 390, height: 900 });
  await expect(shown).toHaveAttribute('aria-modal', 'true');
  const sheet = await shown.boundingBox();
  expect(Math.round(sheet!.width)).toBe(390);
  await expect(shown.getByRole('button', { name: '에이전트 패널 접기', exact: true })).toHaveCount(
    0,
  );
  await shot(member, 'PG-COM-22-390');
  await shown.getByRole('button', { name: '에이전트 닫기', exact: true }).click();
  await expect(member.getByRole('dialog', { name: '에이전트', exact: true })).toHaveCount(0);
  await own.close();
});
