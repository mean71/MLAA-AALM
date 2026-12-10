import { expect, test, type Page } from '@playwright/test';
import {
  activateMember,
  addVirtualAuthenticator,
  collectFailures,
  enterRequirements,
  issueMember,
  shot,
  signupOwnerAndLogin,
} from './helpers';

// 진짜 서버로 도는 줄 — 시퀀스를 화면에서 만들고(참여자 둘 · 메시지 둘 · 조각 하나) → 빈 메시지가 막히는 것을 보고 →
// 그림과 메시지 표를 보고 → 차례를 바꿔 저장하고 → 저장 충돌 · 휴지통 · 복원 → 쓰기 권한이 없는 계정에는 단추가 없는 것까지.

const ROLE = process.env.MLAA_E2E_MEMBER_ROLE ?? '조직 관리자';

/** 로그인한 계정의 쓰기 — 화면과 같은 연산(CSRF 머리 · 요청 ID) */
async function send(page: Page, method: string, url: string, body: unknown) {
  return page.evaluate(
    async ({ method, url, body }) => {
      const xsrf = document.cookie.match(/XSRF-TOKEN=([^;]+)/)?.[1] ?? '';
      const response = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': crypto.randomUUID(),
          'X-XSRF-TOKEN': decodeURIComponent(xsrf),
        },
        body: JSON.stringify(body),
      });
      const text = await response.text();
      return { status: response.status, id: text ? (JSON.parse(text).id as string) : '' };
    },
    { method, url, body },
  );
}

test('시퀀스를 만들어 그림으로 보고, 고치고, 충돌 · 휴지통 · 복원을 거친다', async ({
  page,
  context,
  browser,
}) => {
  test.setTimeout(240_000);
  const tag = String(Date.now());
  await addVirtualAuthenticator(context, page);
  await signupOwnerAndLogin(page, tag);
  const issued = await issueMember(page, tag, ROLE);
  const own = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const member = await own.newPage();
  await addVirtualAuthenticator(own, member);
  await activateMember(member, issued, { standInForCheck: false });
  await member.getByRole('button', { name: '프로젝트 만들기' }).click();
  const projectName = `시퀀스 ${tag.slice(-6)}`;
  await member.getByLabel('프로젝트 이름').fill(projectName);
  await member.getByRole('button', { name: '만들기', exact: true }).click();
  await enterRequirements(member);
  const projectId = new URL(member.url()).pathname.split('/')[2]!;
  const records = `/api/v1/projects/${projectId}/records`;

  for (const [title, kind] of [
    ['고객', '사람'],
    ['주문 서버', '컨테이너'],
  ] as const) {
    const made = await send(member, 'POST', records, {
      kind: '아키텍처 요소',
      title,
      field_values: { 'ael.phase': '목표', 'ael.kind': kind },
    });
    expect(made.status).toBe(201);
  }

  const failures = collectFailures(member);
  await member.goto(`/projects/${projectId}/design/detailed?tab=sequences`);

  await member.getByRole('button', { name: '시퀀스 만들기' }).click();
  const panel = member.getByRole('complementary', { name: '시퀀스 만들기' });
  await panel.getByLabel('이름').fill('주문 흐름');
  for (const name of ['고객', '주문 서버']) {
    await panel.getByLabel('더할 참여자').selectOption({ label: name });
    await panel.getByRole('button', { name: '참여자 줄 더하기' }).click();
  }
  const add = async (n: number, from: string, to: string, text: string) => {
    await panel.getByRole('button', { name: '메시지 줄 더하기' }).click();
    const row = panel.getByRole('group', { name: `메시지 ${n}`, exact: true });
    await row.getByLabel('보내는 참여자').selectOption({ label: from });
    await row.getByLabel('받는 참여자').selectOption({ label: to });
    await row.getByLabel('내용').fill(text);
    return row;
  };
  await add(1, '고객', '주문 서버', '주문한다');
  const reply = await add(2, '주문 서버', '고객', '');
  await reply.getByLabel('응답 메시지').check();
  // 내용이 비면 저장하지 않는다
  await panel.getByRole('button', { name: '만들기', exact: true }).click();
  await expect(panel.getByText('메시지 내용을 적어 주세요')).toBeVisible();
  await reply.getByLabel('내용').fill('주문 번호를 준다');
  await panel.getByRole('button', { name: '조각 더하기' }).click();
  const fragment = panel.getByRole('group', { name: '조각 1', exact: true });
  await fragment.getByLabel('조각 종류').selectOption('선택');
  await fragment.getByLabel('조건').fill('재고가 있으면');
  await panel.evaluate((el) => el.scrollIntoView({ block: 'start' }));
  await shot(member, 'dsn-40-sequence-edit');
  await panel.getByRole('button', { name: '만들기', exact: true }).click();
  await expect(member.getByRole('status').filter({ hasText: '저장했습니다' })).toBeVisible();

  const card = member.getByRole('region', { name: /주문 흐름/ });
  await expect(card.getByRole('img', { name: '시퀀스 그림 — 참여자 2 · 메시지 2' })).toBeVisible();
  await shot(member, 'dsn-40-sequence-list');
  await card.getByLabel('메시지 표').check();
  const table = card.getByRole('table', { name: '메시지 표' });
  await expect(table.getByRole('row').nth(1)).toContainText('주문한다');
  await expect(table.getByRole('row').nth(1)).toContainText('선택 [재고가 있으면]');

  // 차례를 바꿔 저장
  await card.getByRole('button', { name: '편집', exact: true }).click();
  const editing = member.getByRole('complementary', { name: /편집$/ });
  await editing.getByRole('button', { name: '메시지 2 위로' }).click();
  await editing.getByRole('button', { name: '저장', exact: true }).click();
  await card.getByLabel('메시지 표').check();
  await expect(table.getByRole('row').nth(1)).toContainText('주문 번호를 준다');

  // 저장 충돌 — 편집을 연 사이 다른 저장
  await card.getByRole('button', { name: '편집', exact: true }).click();
  const open = member.getByRole('complementary', { name: /편집$/ });
  await open.getByLabel('이름').fill('주문 접수 흐름');
  const found = await member.evaluate(async (url) => {
    const list = await (
      await fetch(url + '?include=lines&kind=' + encodeURIComponent('시퀀스'))
    ).json();
    return list.items[0] as { id: string; version: number; field_values: object };
  }, records);
  const other = await send(member, 'PUT', `/api/v1/records/${found.id}`, {
    base_version: found.version,
    title: '다른 사람이 바꾼 이름',
    field_values: found.field_values,
  });
  expect(other.status).toBe(200);
  await open.getByRole('button', { name: '저장', exact: true }).click();
  await expect(open.getByText('다른 사람이 바꾼 이름')).toBeVisible();
  await open.getByRole('button', { name: /다시 적용/ }).click();
  await open.getByRole('button', { name: '저장', exact: true }).click();
  await expect(member.getByRole('region', { name: /주문 접수 흐름/ })).toBeVisible();

  // 휴지통으로 옮기고 복원
  await member
    .getByRole('region', { name: /주문 접수 흐름/ })
    .getByRole('button', { name: '편집', exact: true })
    .click();
  const last = member.getByRole('complementary', { name: /편집$/ });
  await last.getByRole('button', { name: '휴지통으로' }).click();
  await last.getByRole('button', { name: '휴지통으로 옮기기' }).click();
  await expect(
    member.getByRole('status').filter({ hasText: '휴지통으로 옮겼습니다' }),
  ).toBeVisible();
  await member.getByRole('button', { name: '휴지통', exact: true }).click();
  await member.getByRole('button', { name: /복원/ }).click();
  await expect(member.getByRole('status').filter({ hasText: '복원했습니다' })).toBeVisible();

  // 쓰기 권한이 없는 계정에는 읽기만 — 만들기 · 편집 단추가 없다
  const viewerAccount = await issueMember(page, `${tag}-v`, '조회자', projectName);
  const viewerContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const viewer = await viewerContext.newPage();
  await addVirtualAuthenticator(viewerContext, viewer);
  await activateMember(viewer, viewerAccount, { standInForCheck: false });
  await viewer.goto(`/projects/${projectId}/design/detailed?tab=sequences`);
  await expect(viewer.getByRole('region', { name: /주문 접수 흐름/ })).toBeVisible();
  await expect(viewer.getByRole('button', { name: '시퀀스 만들기' })).toHaveCount(0);
  await expect(viewer.getByRole('button', { name: '편집', exact: true })).toHaveCount(0);
  await viewerContext.close();

  // 충돌을 만든 409 말고는 실패한 요청이 없다
  expect(failures.filter((line) => !line.includes('409'))).toEqual([]);
});
