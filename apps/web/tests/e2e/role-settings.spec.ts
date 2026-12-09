import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import {
  activateMember,
  addVirtualAuthenticator,
  collectFailures,
  issueMember,
  orgMenuLink,
  shot,
  signupOwnerAndLogin,
} from './helpers';

// 권한 설정 — 역할을 세부 권한(할 수 있음 · 남에게 줄 수 있음)으로 만들고 고치고 보관하고, 그 역할을 사람에게 준다.
// 한 조직(소유자 한 명)과 업무 계정 하나를 네 흐름이 차례로 이어 쓴다.
test.describe.configure({ mode: 'serial' });

const ROLE = '프로젝트 만들기만';
const TEMP = '임시 보기 역할';
let owner: Page;
let ownerContext: BrowserContext;
let member: Page;
let memberContext: BrowserContext;
let memberName = '';
let projectId = '';

async function openRoleSettings(page: Page) {
  await orgMenuLink(page, '사용자 관리').click();
  await page.getByRole('tab', { name: '권한 설정' }).click();
  await expect(page.getByRole('heading', { name: /^권한 설정/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^편집자/ })).toBeVisible();
}

/** 칸을 켜고 끄는 동안 서버 호출을 센다 — 0이어야 한다 */
async function countApiCalls(page: Page, work: () => Promise<void>) {
  let calls = 0;
  const listen = (request: { url: () => string }) => {
    if (new URL(request.url()).pathname.startsWith('/api/')) {
      calls += 1;
    }
  };
  page.on('request', listen);
  await work();
  page.off('request', listen);
  return calls;
}

/** [패스키로 저장] — 도전값(권한 역할) → 승인 → 역할 쓰기 */
async function saveWithPasskey(page: Page, method: 'POST' | 'PUT') {
  const challenge = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === '/api/v1/approval-challenges' &&
      response.request().method() === 'POST',
  );
  const write = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname.startsWith('/api/v1/org/roles') &&
      !new URL(response.url()).pathname.endsWith('impact-preview') &&
      response.request().method() === method,
  );
  await page
    .getByRole('region', { name: '저장 전 확인' })
    .getByRole('button', { name: '패스키로 저장' })
    .click();
  const challenged = await challenge;
  expect(challenged.status()).toBe(201);
  expect(challenged.request().postDataJSON()).toMatchObject({ target_kind: '권한 역할' });
  const saved = await write;
  expect(saved.status()).toBe(method === 'POST' ? 201 : 200);
  await expect(page.getByText('역할을 저장했습니다')).toBeVisible();
}

function cell(page: Page, action: string, column: '할 수 있음' | '남에게 줄 수 있음') {
  return page.getByRole('checkbox', { name: `${action} — ${column}`, exact: true });
}

test.beforeAll(async ({ browser }) => {
  ownerContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  // 이 시험은 기기 설정(emulateMedia)으로 밝음 · 어두움을 오간다 — 모양을 「기기 따름」으로 골라 둔다(고른 적이 없으면 어두움)
  await ownerContext.addInitScript(() => window.localStorage.setItem('mlaa.appearance', 'system'));
  owner = await ownerContext.newPage();
  await addVirtualAuthenticator(ownerContext, owner);
  await signupOwnerAndLogin(owner, String(Date.now()));
});

test.afterAll(async () => {
  await memberContext?.close();
  await ownerContext?.close();
});

test('역할을 만들고 사람에게 주면 그 사람이 그 권한으로 일한다', async ({ browser }) => {
  test.setTimeout(180_000);
  const tag = String(Date.now());
  const failures = collectFailures(owner);
  await openRoleSettings(owner);
  await shot(owner, '권한설정-1440-목록');
  await owner.getByRole('button', { name: '역할 만들기', exact: true }).click();
  await owner.getByLabel('역할 이름', { exact: true }).fill(ROLE);
  await owner.getByRole('radio', { name: /^조직/ }).check();
  // 칸을 켜고 끄는 동안 서버를 부르지 않는다 — 따름(목록 · 활동 기록 보기)은 화면이 함께 켠다
  const calls = await countApiCalls(owner, async () => {
    await cell(owner, '프로젝트 만들기', '할 수 있음').check();
    await expect(cell(owner, '프로젝트 목록 · 활동 기록 보기', '할 수 있음')).toBeChecked();
    await cell(owner, '팀 관리', '할 수 있음').check();
    await cell(owner, '팀 관리', '할 수 있음').uncheck();
  });
  expect(calls).toBe(0);
  await expect(owner.getByText(/함께 켜진 칸/)).toBeVisible();
  await shot(owner, '권한설정-1440-편집');
  await owner.getByRole('button', { name: '저장 전 확인' }).click();
  await expect(owner.getByRole('region', { name: '저장 전 확인' })).toBeVisible();
  await expect(owner.getByText('아직 이 역할을 받은 사람이 없습니다')).toBeVisible();
  await shot(owner, '권한설정-1440-저장전확인');
  await saveWithPasskey(owner, 'POST');

  // 그 역할을 붙여 발급 → 받은 사람이 프로젝트를 만든다
  const issued = await issueMember(owner, tag, ROLE);
  memberName = issued.memberName;
  memberContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  member = await memberContext.newPage();
  await addVirtualAuthenticator(memberContext, member);
  await activateMember(member, issued, { standInForCheck: false });
  await member.getByRole('button', { name: '프로젝트 만들기' }).click();
  await member.getByLabel('프로젝트 이름').fill(`역할 시험 ${tag.slice(-6)}`);
  await member.getByRole('button', { name: '만들기', exact: true }).click();
  await expect(member).toHaveURL(/\/projects\/[^/]+\/requirements$/);
  projectId = new URL(member.url()).pathname.split('/')[2];
  expect(failures).toEqual([]);
});

test('고치기 — 저장 전 확인에서 잃는 사람을 보고 저장하면 다음 판정부터 권한이 준다', async () => {
  await openRoleSettings(owner);
  await owner.getByRole('button', { name: new RegExp(`^${ROLE}`) }).click();
  await expect(owner.getByText(/받은 사람 1/).first()).toBeVisible();
  await owner.getByRole('button', { name: '편집', exact: true }).click();
  await cell(owner, '프로젝트 만들기', '할 수 있음').uncheck();
  await expect(owner.getByText(/할 수 있음 \+0 −1/)).toBeVisible();
  await owner.getByRole('button', { name: '저장 전 확인' }).click();
  const confirm = owner.getByRole('region', { name: '저장 전 확인' });
  await expect(
    confirm.getByText(/받은 사람 1 · 할 수 있는 일이 느는 사람 0 · 주는 사람 1/),
  ).toBeVisible();
  await confirm.getByText(/사람별 바뀌는 일/).click();
  await expect(confirm.getByText(/못 하게 되는 일: 프로젝트 만들기/)).toBeVisible();
  await shot(owner, '권한설정-1440-고치기-확인');
  // 확인 뒤 칸을 바꾸면 확인이 닫히고 다시 확인해야 한다
  await cell(owner, '팀 관리', '할 수 있음').check();
  await expect(owner.getByText('칸이 바뀌어 확인을 닫았습니다 — 다시 확인해 주세요')).toBeVisible();
  await cell(owner, '팀 관리', '할 수 있음').uncheck();
  await owner.getByRole('button', { name: '저장 전 확인' }).click();
  await saveWithPasskey(owner, 'PUT');
  await member.goto('/');
  await expect(member.getByRole('heading', { name: '프로젝트' })).toBeVisible();
  await expect(member.getByRole('button', { name: '프로젝트 만들기' })).toHaveCount(0);
});

test('보관과 복원 — 받은 사람이 없는 역할만 보관하고, 보관한 역할을 되돌린다', async () => {
  await openRoleSettings(owner);
  await owner.getByRole('button', { name: '역할 만들기', exact: true }).click();
  await owner.getByLabel('역할 이름', { exact: true }).fill(TEMP);
  await cell(owner, '내용 보기', '할 수 있음').check();
  await owner.getByRole('button', { name: '저장 전 확인' }).click();
  await saveWithPasskey(owner, 'POST');
  // 받은 사람이 있는 역할은 보관 단추가 꺼져 있다
  await owner.getByRole('button', { name: new RegExp(`^${ROLE}`) }).click();
  await expect(owner.getByRole('button', { name: '보관', exact: true })).toBeDisabled();
  await owner.getByRole('button', { name: new RegExp(`^${TEMP}`) }).click();
  await owner.getByRole('button', { name: '보관', exact: true }).click();
  await owner.getByRole('group').getByRole('button', { name: '보관', exact: true }).click();
  await expect(owner.getByText('역할을 보관했습니다')).toBeVisible();
  await owner.getByRole('button', { name: new RegExp(`^${TEMP}.*보관함`) }).click();
  await shot(owner, '권한설정-1440-보관');
  await owner.getByRole('button', { name: '복원', exact: true }).click();
  await owner.getByRole('group').getByRole('button', { name: '복원', exact: true }).click();
  await expect(owner.getByText('역할을 복원했습니다')).toBeVisible();
});

test('있는 계정에 승인자 역할을 패스키로 주면 그 계정이 승인한다', async () => {
  await orgMenuLink(owner, '사용자 관리').click();
  await owner
    .getByRole('table', { name: '계정 표' })
    .getByRole('link', { name: memberName })
    .click();
  await owner.getByRole('tab', { name: /^역할/ }).click();
  await owner.getByRole('button', { name: '역할 주기' }).click();
  const card = owner.getByRole('region', { name: '역할 주기' });
  const row = card.getByRole('group', { name: '프로젝트 1' });
  await row.getByLabel('프로젝트', { exact: true }).selectOption({ value: projectId });
  await row.getByRole('checkbox', { name: /^승인자/ }).check();
  await shot(owner, '역할탭-승인자-주기');
  const challenge = owner.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === '/api/v1/approval-challenges' &&
      response.request().method() === 'POST',
  );
  const granted = owner.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === '/api/v1/org/role-grants' &&
      response.request().method() === 'POST',
  );
  await card.getByRole('button', { name: '저장', exact: true }).click();
  expect((await challenge).request().postDataJSON().role_id).toBeTruthy();
  expect((await granted).status()).toBe(201);
  await expect(owner.getByText('역할을 주었습니다')).toBeVisible();

  // 승인자 역할을 받은 계정이 자기 프로젝트의 요구를 승인한다
  await member.goto(`/projects/${projectId}/requirements`);
  await member.getByRole('button', { name: '기능 영역 추가' }).click();
  const area = member.getByRole('complementary', { name: '기능 영역 만들기' });
  await area.getByLabel('이름').fill('회원 관리');
  await area.getByRole('button', { name: '저장' }).click();
  await expect(member.getByText('기능 영역을 저장했습니다')).toBeVisible();
  await member.getByRole('button', { name: '요구 만들기', exact: true }).click();
  const create = member.getByRole('complementary', { name: '요구 만들기' });
  await create.getByLabel('이름').fill('승인자가 승인한다');
  await create.getByRole('button', { name: '저장' }).click();
  await expect(member.getByRole('heading', { name: /^REQ-\d+ 승인자가 승인한다$/ })).toBeVisible();
  await member.getByRole('button', { name: '승인', exact: true }).click();
  await expect(member.getByText(/버전 1이 승인본입니다/)).toBeVisible();

  // 화면 사진 — 폭 1024 · 휴대폰 · 어두운 테마, 요구 목록의 결재할 일 패널(가로 넘침 없음)
  await openRoleSettings(owner);
  await owner.getByRole('button', { name: new RegExp(`^${ROLE}`) }).click();
  for (const [width, height, name] of [
    [1024, 768, '권한설정-1024'],
    [390, 844, '권한설정-휴대폰'],
  ] as const) {
    await owner.setViewportSize({ width, height });
    await shot(owner, name);
    // 가로로 넘치지 않는다
    const overflow = await owner.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);
  }
  await owner.setViewportSize({ width: 1440, height: 900 });
  await owner.emulateMedia({ colorScheme: 'dark' });
  await owner.getByRole('tab', { name: '견주기' }).click();
  await shot(owner, '권한설정-어두운-견주기');
  await owner.getByRole('tab', { name: '역할', exact: true }).click();
  await shot(owner, '권한설정-어두운-역할');
  // 편집 중 긴 표를 내려도 열 머리 · 역할 목록 · 아래 행동 띠가 화면 안에 남는다
  await owner.getByRole('button', { name: '편집', exact: true }).click();
  for (const [width, height, scheme, name] of [
    [1440, 900, 'dark', '권한설정-편집-내림-어두운-1440'],
    [1440, 900, 'light', '권한설정-편집-내림-1440'],
    [1024, 768, 'light', '권한설정-편집-내림-1024'],
    [390, 844, 'light', '권한설정-편집-내림-휴대폰'],
  ] as const) {
    await owner.setViewportSize({ width, height });
    await owner.emulateMedia({ colorScheme: scheme });
    await owner.locator('#main').evaluate((main) => main.scrollTo(0, main.scrollHeight / 2));
    const head = owner.getByRole('row').filter({ hasText: '남에게 줄 수 있음' }).first();
    await expect(head).toBeInViewport();
    await expect(owner.getByRole('button', { name: '저장 전 확인' })).toBeInViewport();
    if (width >= 1024) {
      await expect(owner.getByRole('list', { name: '역할 목록' })).toBeInViewport();
    }
    await shot(owner, name);
  }
  await owner.setViewportSize({ width: 1440, height: 900 });
  await owner.emulateMedia({ colorScheme: 'light' });
  await owner.getByRole('button', { name: '취소', exact: true }).click();
  // 결재할 일 패널 · 좁아진 요구 표 — 긴 이름의 요구를 결재 요청으로 올려 패널에 줄을 둔다
  await member.goto(`/projects/${projectId}/requirements`);
  await member.getByRole('button', { name: '요구 만들기', exact: true }).click();
  const long = member.getByRole('complementary', { name: '요구 만들기' });
  await long
    .getByLabel('이름')
    .fill('초대받은 사람만 이메일 인증을 마친 뒤 조직에 가입하고 첫 패스키를 등록한다');
  // 기능 영역의 기본값은 선택지가 도착한 뒤에 놓인다 — 놓인 것을 보고 저장한다
  await expect(long.getByLabel('기능 영역')).not.toHaveValue('');
  await long.getByRole('button', { name: '저장' }).click();
  await expect(member.getByRole('heading', { name: /^REQ-\d+ 초대받은/ })).toBeVisible();
  await member.getByRole('button', { name: '결재 요청', exact: true }).click();
  await expect(member.getByText(/^결재 요청됨 · /)).toBeVisible();
  await member.goto(`/projects/${projectId}/requirements?panel=approval-requests`);
  const todoRow = member
    .getByRole('table', { name: '결재할 일 표' })
    .getByRole('button', { name: /초대받은 사람만/ });
  await expect(todoRow).toBeVisible();
  await member.setViewportSize({ width: 1024, height: 768 });
  await expect(todoRow).toBeVisible();
  await shot(member, '요구목록-1024-결재할일');
  await member.setViewportSize({ width: 1440, height: 900 });
  await expect(todoRow).toBeVisible();
  await shot(member, '요구목록-1440-결재할일');
});
