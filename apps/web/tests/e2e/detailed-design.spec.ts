import { expect, test, type Page } from '@playwright/test';
import {
  activateMember,
  addVirtualAuthenticator,
  collectFailures,
  issueMember,
  shot,
  signupOwnerAndLogin,
} from './helpers';

// 진짜 서버로 도는 줄 — 설계 기록(권한 설계 · 상태 전이 · 프로그램 설계)을 기록 쓰기로 싣고 →
// 권한 매트릭스를 열어 역할 하나의 열을 따라 읽고 → 조건 칸을 펼쳐 조건 글을 보고 →
// 상세 설계의 프로그램 설계 · 상태 전이로 건너가 카드와 상태 × 사건 표를 보고 → 상세 설계서를 문서로 본다.
// 같은 일을 키보드만으로도 한다. 시험이 대신 답하는 요청은 없다.

const ROLE = process.env.MLAA_E2E_MEMBER_ROLE ?? '조직 관리자';

const AUTHZ = {
  kind: '권한 설계',
  title: '쇼핑몰 권한 정의서',
  field_values: {
    'azd.system': '쇼핑몰',
    azr_lines: [
      { 'azr.id': 'R-ADMIN', 'azr.name': '운영자', 'azr.scope': '서비스', 'azr.duty': '주문 관리' },
      { 'azr.id': 'R-AGENT', 'azr.name': '상담원', 'azr.scope': '서비스', 'azr.duty': '문의 응대' },
      { 'azr.id': 'R-BUYER', 'azr.name': '구매자', 'azr.scope': '고객' },
    ],
    aza_lines: [
      {
        'aza.id': 'P-ORDER-VIEW',
        'aza.name': '주문 보기',
        'aza.human_only': false,
        'aza.agent': '예',
        'aza.agent_rule': '읽기만',
      },
      {
        'aza.id': 'P-ORDER-CANCEL',
        'aza.name': '주문 취소',
        'aza.human_only': true,
        'aza.agent': '아니오',
      },
      { 'aza.id': 'P-REFUND', 'aza.name': '환불', 'aza.human_only': true, 'aza.agent': '아니오' },
    ],
    azc_lines: [
      { 'azc.action': 'P-ORDER-VIEW', 'azc.role': 'R-ADMIN', 'azc.value': '예' },
      { 'azc.action': 'P-ORDER-VIEW', 'azc.role': 'R-AGENT', 'azc.value': '예' },
      {
        'azc.action': 'P-ORDER-VIEW',
        'azc.role': 'R-BUYER',
        'azc.value': '조건',
        'azc.rule': '자기 주문만',
      },
      { 'azc.action': 'P-ORDER-CANCEL', 'azc.role': 'R-ADMIN', 'azc.value': '예' },
      {
        'azc.action': 'P-ORDER-CANCEL',
        'azc.role': 'R-AGENT',
        'azc.value': '조건',
        'azc.rule': '본인 담당 주문만',
        'azc.basis': '상담 운영 기준',
      },
      {
        'azc.action': 'P-REFUND',
        'azc.role': 'R-AGENT',
        'azc.value': '아니오',
        'azc.reason': '돈이 움직임',
      },
    ],
  },
};
const MACHINE = {
  kind: '상태 전이',
  title: '주문',
  field_values: {
    sts_lines: [
      { 'sts.name': '접수', 'sts.start': true, 'sts.end': false },
      { 'sts.name': '배송', 'sts.start': false, 'sts.end': false },
      { 'sts.name': '완료', 'sts.start': false, 'sts.end': true },
    ],
    stt_lines: [
      { 'stt.from': '(없음)', 'stt.event': '구매자 주문', 'stt.to': '접수' },
      {
        'stt.from': '접수',
        'stt.event': '운영자 출고',
        'stt.to': '배송',
        'stt.perm': 'P-ORDER-SHIP',
      },
      { 'stt.from': '배송', 'stt.event': '구매자 수령', 'stt.cond': '수령 확인', 'stt.to': '완료' },
    ],
  },
};
const PROGRAM = {
  kind: '프로그램 설계',
  title: 'orders/OrderService.java',
  description: '주문 상태를 바꾸는 처리',
  field_values: { 'pgm.logic': '출고 → 배송 → 완료' },
};

/** 로그인한 계정의 쓰기 — 화면과 같은 연산(CSRF 머리 · 요청 ID) */
async function write(page: Page, url: string, body: unknown): Promise<number> {
  return page.evaluate(
    async ({ url, body }) => {
      const xsrf = document.cookie.match(/XSRF-TOKEN=([^;]+)/)?.[1] ?? '';
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': crypto.randomUUID(),
          'X-XSRF-TOKEN': decodeURIComponent(xsrf),
        },
        body: JSON.stringify(body),
      });
      return response.status;
    },
    { url, body },
  );
}

/** 열린 화면의 누를 것 · 표에 이름이 없는 것을 센다(자동 접근성 점검 — 이름 · 머리) */
async function unnamed(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    const name = (el: Element) =>
      (el.getAttribute('aria-label') ?? '') +
      (el.textContent ?? '').trim() +
      (el.getAttribute('title') ?? '');
    for (const el of document.querySelectorAll(
      'main button, main a[href], main select, main input',
    )) {
      const labelled =
        name(el) ||
        (el.id && document.querySelector(`label[for="${el.id}"]`)) ||
        el.closest('label') ||
        el.getAttribute('placeholder');
      if (!labelled) out.push(el.outerHTML.slice(0, 80));
    }
    for (const table of document.querySelectorAll('main table')) {
      if (!table.getAttribute('aria-label') && !table.querySelector('caption'))
        out.push('표 이름 없음');
    }
    return out;
  });
}

async function seed(page: Page, browserNew: () => Promise<Page>, tag: string) {
  await signupOwnerAndLogin(page, tag);
  const issued = await issueMember(page, tag, ROLE);
  const member = await browserNew();
  await activateMember(member, issued, { standInForCheck: false });
  await member.getByRole('button', { name: '프로젝트 만들기' }).click();
  await member.getByLabel('프로젝트 이름').fill(`설계 프로젝트 ${tag.slice(-6)}`);
  await member.getByRole('button', { name: '만들기', exact: true }).click();
  await expect(member).toHaveURL(/\/projects\/[^/]+\/requirements$/);
  const projectId = new URL(member.url()).pathname.split('/')[2]!;
  for (const record of [AUTHZ, MACHINE, PROGRAM]) {
    expect(await write(member, `/api/v1/projects/${projectId}/records`, record)).toBe(201);
  }
  return { member, projectId };
}

test('권한 매트릭스에서 역할 하나를 따라 읽고 조건을 펼친 뒤, 프로그램 설계 · 상태 전이로 건너가 문서로 본다', async ({
  page,
  context,
  browser,
}) => {
  test.setTimeout(180_000);
  const tag = String(Date.now());
  await addVirtualAuthenticator(context, page);
  const { member } = await seed(
    page,
    async () => {
      const c = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const p = await c.newPage();
      await addVirtualAuthenticator(c, p);
      return p;
    },
    tag,
  );
  const failures = collectFailures(member);
  const menu = member.getByRole('navigation', { name: '왼쪽 메뉴' });

  // 권한 매트릭스 — 줄 = 행위, 열 = 역할(범위로 묶음) + 에이전트
  await menu.getByRole('link', { name: '권한 매트릭스' }).click();
  await expect(member.getByRole('heading', { name: '권한 매트릭스', level: 1 })).toBeVisible();
  const grid = member.getByRole('grid', { name: '역할 × 행위 표' });
  await expect(grid).toBeVisible();
  await expect(grid.getByRole('columnheader', { name: '서비스' })).toBeVisible();
  await expect(grid.getByRole('columnheader', { name: '에이전트' }).first()).toBeVisible();
  await expect(member.getByText('대상 시스템 쇼핑몰')).toBeVisible();
  await shot(member, 'dsn-41-matrix');

  // 역할 하나(상담원)의 열을 따라 읽는다
  await member.getByLabel('역할', { exact: true }).selectOption({ label: '상담원' });
  await expect(grid.getByRole('columnheader', { name: '운영자' })).toHaveCount(0);
  await expect(grid.getByLabel('주문 보기 · 상담원: 예')).toBeVisible();
  await expect(grid.getByLabel('환불 · 상담원: 아니오')).toBeVisible();
  // 조건 칸을 펼친다 — 조건 글과 근거
  await grid.getByLabel('주문 취소 · 상담원: 조건').click();
  await expect(grid.getByText('본인 담당 주문만')).toBeVisible();
  await expect(grid.getByText('상담 운영 기준')).toBeVisible();
  await shot(member, 'dsn-41-condition');

  // 이름 찾기 — 행위 이름이나 ID
  await member.getByLabel('행위 찾기').fill('취소');
  await expect(member.getByRole('status').filter({ hasText: '행위 1 / 3' })).toBeVisible();
  await member.getByLabel('행위 찾기').fill('');

  // 거르기 — 어느 역할에도 예 · 조건이 없는 행위(빈 칸은 기본 거부)
  await member.getByLabel('역할', { exact: true }).selectOption({ label: '모든 역할' });
  await member
    .getByLabel('보기', { exact: true })
    .selectOption({ label: '어느 역할에도 없는 행위' });
  await expect(member.getByRole('status').filter({ hasText: '행위 1 / 3' })).toBeVisible();
  await expect(grid.getByRole('rowheader', { name: /환불/ })).toBeVisible();

  // 역할 표 — 역할을 누르면 행렬에서 그 역할만
  await member.getByRole('tab', { name: /^역할 \d/ }).click();
  const roles = member.getByRole('table', { name: '역할 표' });
  await expect(roles.getByRole('row')).toHaveCount(4);
  await roles.getByRole('button', { name: '구매자' }).click();
  await expect(member.getByLabel('역할', { exact: true })).toHaveValue('R-BUYER');
  expect(await unnamed(member)).toEqual([]);

  // 상세 설계 — 현황에서 프로그램 설계로
  await menu.getByRole('link', { name: '상세 설계' }).click();
  await expect(member.getByRole('heading', { name: '상세 설계', level: 1 })).toBeVisible();
  await member
    .getByRole('link', { name: /프로그램 설계/ })
    .first()
    .click();
  await member
    .getByRole('table', { name: '프로그램 표' })
    .getByRole('button', { name: 'orders/OrderService.java' })
    .click();
  const card = member.getByRole('region', { name: /orders\/OrderService\.java/ });
  await expect(card.getByText('주문 상태를 바꾸는 처리')).toBeVisible();
  await expect(card.getByText('출고 → 배송 → 완료')).toBeVisible();
  expect(await unnamed(member)).toEqual([]);

  // 상태 전이 — 상태 × 사건 표
  await member
    .getByRole('navigation', { name: '상세 설계의 탭' })
    .getByRole('button', { name: /상태 전이/ })
    .click();
  await member
    .getByRole('table', { name: '상태 전이 표' })
    .getByRole('button', { name: '주문' })
    .click();
  const table = member.getByRole('grid', { name: '주문 상태 × 사건 표' });
  await expect(table.getByLabel('접수 · 운영자 출고: → 배송')).toBeVisible();
  await table.getByLabel('배송 · 구매자 수령: → 완료').click();
  await expect(table.getByText(/조건 수령 확인/)).toBeVisible();
  await shot(member, 'dsn-40-states');

  // 문서 — 상세 설계서(종이 모양)
  await member
    .getByRole('navigation', { name: '상세 설계의 탭' })
    .getByRole('button', { name: '문서' })
    .click();
  const doc = member.getByRole('article', { name: '상세 설계서' });
  await expect(doc.getByRole('heading', { name: '상세 설계서' })).toBeVisible();
  await expect(doc.getByText('orders/OrderService.java')).toBeVisible();
  await expect(doc.getByRole('link', { name: /권한 매트릭스에서 봅니다/ })).toBeVisible();
  expect(await unnamed(member)).toEqual([]);
  expect(failures).toEqual([]);
});

test('키보드만으로 권한 매트릭스의 조건을 펼치고 상세 설계의 탭을 옮긴다', async ({
  page,
  context,
  browser,
}) => {
  test.setTimeout(180_000);
  const tag = String(Date.now());
  await addVirtualAuthenticator(context, page);
  const { member, projectId } = await seed(
    page,
    async () => {
      const c = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const p = await c.newPage();
      await addVirtualAuthenticator(c, p);
      return p;
    },
    tag,
  );
  await member.goto(`/projects/${projectId}/design/authz-matrix`);
  const grid = member.getByRole('grid', { name: '역할 × 행위 표' });
  await expect(grid).toBeVisible();
  // Tab으로 행렬의 첫 줄 머리까지 — 행렬은 탭 차례에 한 자리
  const first = grid.getByRole('rowheader', { name: /주문 보기/ });
  for (
    let i = 0;
    i < 40 && !(await first.evaluate((el) => el === document.activeElement));
    i += 1
  ) {
    await member.keyboard.press('Tab');
  }
  await expect(first).toBeFocused();
  await member.keyboard.press('ArrowDown');
  await expect(grid.getByRole('rowheader', { name: /주문 취소/ })).toBeFocused();
  await member.keyboard.press('ArrowRight');
  await member.keyboard.press('ArrowRight');
  const cell = grid.getByLabel('주문 취소 · 상담원: 조건');
  await expect(cell).toBeFocused();
  await member.keyboard.press('Enter');
  await expect(cell).toHaveAttribute('aria-expanded', 'true');
  await expect(grid.getByText('본인 담당 주문만')).toBeVisible();
  await member.keyboard.press('Enter');
  await expect(grid.getByText('본인 담당 주문만')).toHaveCount(0);
  await member.keyboard.press('Home');
  await expect(grid.getByRole('rowheader', { name: /주문 취소/ })).toBeFocused();
  await member.keyboard.press('Enter');
  await expect(grid.getByText('사람만', { exact: true }).first()).toBeVisible();

  // 상세 설계 — 탭 단추를 Tab · Enter로
  await member.goto(`/projects/${projectId}/design/detailed`);
  const tabs = member.getByRole('navigation', { name: '상세 설계의 탭' });
  const states = tabs.getByRole('button', { name: /상태 전이/ });
  for (
    let i = 0;
    i < 40 && !(await states.evaluate((el) => el === document.activeElement));
    i += 1
  ) {
    await member.keyboard.press('Tab');
  }
  await expect(states).toBeFocused();
  await member.keyboard.press('Enter');
  const pick = member
    .getByRole('table', { name: '상태 전이 표' })
    .getByRole('button', { name: '주문' });
  for (let i = 0; i < 40 && !(await pick.evaluate((el) => el === document.activeElement)); i += 1) {
    await member.keyboard.press('Tab');
  }
  await member.keyboard.press('Enter');
  await expect(member.getByRole('grid', { name: '주문 상태 × 사건 표' })).toBeVisible();
});
