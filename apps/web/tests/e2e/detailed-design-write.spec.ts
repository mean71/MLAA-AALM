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

// 진짜 서버로 도는 줄 — 상태 전이를 화면에서 만들고(상태 셋 · 전이 둘) → 빈 전이가 막히는 것을 보고 →
// 현황의 살필 것 수가 바뀌는 것을 보고 → 프로그램을 만들어 모듈 · 계층을 고르면 패키지 경로가 계산되는 것을 보고 →
// 저장 충돌 · 휴지통 · 복원까지. 시험이 대신 답하는 요청은 없다.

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

test('상태 전이와 프로그램을 만들어 고치고, 충돌 · 휴지통 · 복원을 거친다', async ({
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
  await member.getByLabel('프로젝트 이름').fill(`상세 설계 ${tag.slice(-6)}`);
  await member.getByRole('button', { name: '만들기', exact: true }).click();
  await enterRequirements(member);
  const projectId = new URL(member.url()).pathname.split('/')[2]!;
  const records = `/api/v1/projects/${projectId}/records`;

  // 경로 계산의 재료 — 규칙 틀 · 계층 · 컨테이너 · 모듈(아키텍처 설계의 것)
  const element = async (title: string, values: Record<string, string>) => {
    const made = await send(member, 'POST', records, {
      kind: '아키텍처 요소',
      title,
      field_values: { 'ael.phase': '목표', ...values },
    });
    expect(made.status).toBe(201);
    return made.id;
  };
  const frame = await element('서버 규칙', { 'ael.kind': '규칙 틀' });
  await element('서비스 계층', {
    'ael.kind': '계층',
    'ael.parent': frame,
    'ael.folder': 'service',
  });
  const server = await element('서버 앱', {
    'ael.kind': '컨테이너',
    'ael.code_root': 'apps/api/src',
    'ael.layout': '기능 먼저',
    'ael.frame': frame,
  });
  await element('주문', {
    'ael.kind': '컴포넌트',
    'ael.comp_kind': '모듈',
    'ael.parent': server,
    'ael.folder': 'orders',
  });

  const failures = collectFailures(member);
  await member.goto(`/projects/${projectId}/design/detailed?tab=states`);

  // 상태 전이 만들기
  await member.getByRole('button', { name: '상태 전이 만들기' }).click();
  const panel = member.getByRole('complementary', { name: '상태 전이 만들기' });
  await panel.getByLabel('대상', { exact: true }).fill('주문');
  for (const [index, name] of ['접수', '배송', '보류'].entries()) {
    await panel.getByRole('button', { name: '상태 줄 더하기' }).click();
    await panel.getByLabel(`상태 ${index + 1} 이름`).fill(name);
  }
  await panel.getByRole('group', { name: '상태 2', exact: true }).getByLabel('끝').check();
  await panel.getByRole('button', { name: '전이 줄 더하기' }).click();
  const first = panel.getByRole('group', { name: '전이 1', exact: true });
  await first.getByLabel('출발 상태').selectOption({ label: '시작점' });
  await first.getByLabel('도착 상태').selectOption({ label: '접수' });
  // 사건이 비면 저장하지 않는다
  await panel.getByRole('button', { name: '만들기', exact: true }).click();
  await expect(panel.getByText('사건을 적어 주세요')).toBeVisible();
  await first.getByLabel('사건').fill('주문');
  await panel.getByRole('button', { name: '전이 줄 더하기' }).click();
  const second = panel.getByRole('group', { name: '전이 2', exact: true });
  await second.getByLabel('출발 상태').selectOption({ label: '접수' });
  await second.getByLabel('도착 상태').selectOption({ label: '배송' });
  await second.getByLabel('사건').fill('출고');
  await panel.evaluate((el) => el.scrollIntoView({ block: 'start' }));
  await shot(member, 'dsn-40-state-edit');
  await panel.getByRole('button', { name: '만들기', exact: true }).click();
  await expect(member.getByRole('status').filter({ hasText: '저장했습니다' })).toBeVisible();
  await expect(member.getByText('들어갈 수 없는 상태 1 (보류)', { exact: false })).toBeVisible();

  await shot(member, 'dsn-40-state-list');

  // 상태 이름을 바꾸면 전이가 따라온다
  await member.getByRole('button', { name: '편집', exact: true }).click();
  const editing = member.getByRole('complementary', { name: /편집$/ });
  await editing.getByLabel('상태 1 이름').fill('접수됨');
  await editing.getByRole('button', { name: '저장', exact: true }).click();
  await expect(
    member.getByRole('grid', { name: '주문 상태 × 사건 표' }).getByLabel('접수됨 · 출고: → 배송'),
  ).toBeVisible();

  // 프로그램 만들기 — 모듈 · 계층을 고르면 경로가 계산된다
  await member.goto(`/projects/${projectId}/design/detailed?tab=programs`);
  await member.getByRole('button', { name: '프로그램 만들기' }).click();
  const program = member.getByRole('complementary', { name: '프로그램 만들기' });
  await program.getByLabel('이름').fill('OrderService');
  await program.getByLabel('모듈').selectOption({ label: '주문' });
  await program.getByLabel('계층').selectOption({ label: '서비스 계층' });
  await expect(program.getByText('apps/api/src/orders/service')).toBeVisible();
  await program.getByLabel('처리 로직').fill('주문을 받는다\n상태를 바꾼다');
  await program.evaluate((el) => el.scrollIntoView({ block: 'start' }));
  await shot(member, 'dsn-40-program-edit');
  await program.getByRole('button', { name: '만들기', exact: true }).click();
  const card = member.getByRole('region', { name: /OrderService/ });
  await expect(card.getByText('apps/api/src/orders/service')).toBeVisible();

  await shot(member, 'dsn-40-program-list');

  // 저장 충돌 — 편집을 연 사이 다른 저장
  await card.getByRole('button', { name: '편집', exact: true }).click();
  const open = member.getByRole('complementary', { name: /편집$/ });
  await open.getByLabel('출력').fill('주문 번호');
  const list = await member.evaluate(async (url) => {
    const found = await (await fetch(url + '?kind=' + encodeURIComponent('프로그램 설계'))).json();
    return found.items[0] as { id: string; version: number; field_values: object };
  }, records);
  const other = await send(member, 'PUT', `/api/v1/records/${list.id}`, {
    base_version: list.version,
    title: 'OrderService',
    field_values: { ...list.field_values, 'pgm.input': '다른 사람이 적은 입력' },
  });
  expect(other.status).toBe(200);
  await open.getByRole('button', { name: '저장', exact: true }).click();
  await expect(open.getByText('다른 사람이 적은 입력')).toBeVisible();
  await shot(member, 'dsn-40-conflict');
  await open.getByRole('button', { name: /다시 적용/ }).click();
  await open.getByRole('button', { name: '저장', exact: true }).click();
  await expect(card.getByText('주문 번호')).toBeVisible();
  await expect(card.getByText('다른 사람이 적은 입력')).toBeVisible();

  // 휴지통으로 옮기고 복원
  await card.getByRole('button', { name: '편집', exact: true }).click();
  const last = member.getByRole('complementary', { name: /편집$/ });
  await last.getByRole('button', { name: '휴지통으로' }).click();
  await last.getByRole('button', { name: '휴지통으로 옮기기' }).click();
  await expect(
    member.getByRole('status').filter({ hasText: '휴지통으로 옮겼습니다' }),
  ).toBeVisible();
  await member.getByRole('button', { name: '휴지통', exact: true }).click();
  await member.getByRole('button', { name: /복원/ }).click();
  await expect(member.getByRole('status').filter({ hasText: '복원했습니다' })).toBeVisible();

  // 충돌을 만든 409 말고는 실패한 요청이 없다
  expect(failures.filter((line) => !line.includes('409'))).toEqual([]);
});
