import { expect, type BrowserContext, type Page, type Locator } from '@playwright/test';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

// 흐름 시험의 도우미 — 진짜 서버(8080)와 화면 개발 서버(5173)에 붙는다.
// 서버는 메일을 보내지 않고 로그에 찍으므로, 인증번호와 활성화 링크는 서버 로그 파일(MLAA_E2E_SERVER_LOG)에서 읽는다.

const SERVER_LOG = process.env.MLAA_E2E_SERVER_LOG;
const SHOTS = process.env.MLAA_E2E_SHOTS;

export async function shot(page: Page, name: string) {
  if (SHOTS) {
    mkdirSync(SHOTS, { recursive: true });
    await page.screenshot({ path: join(SHOTS, `${name}.png`) });
  }
}

/** 가상 인증기 — 기기가 계정을 찾아 주는 패스키, 사용자 확인됨. 창(브라우저 맥락)마다 따로 가진다 */
export async function addVirtualAuthenticator(context: BrowserContext, page: Page) {
  const cdp = await context.newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2',
      transport: 'internal',
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
}

/** 서버 로그에서 그 주소로 간 메일의 본문들(보낸 차례대로) */
function mailBodies(email: string): string[] {
  if (!SERVER_LOG) {
    throw new Error('MLAA_E2E_SERVER_LOG(서버 로그 파일)를 주어야 메일을 읽는다');
  }
  return readFileSync(SERVER_LOG, 'utf8')
    .split('\n')
    .filter((text) => text.includes('메일(보내지 않음)') && text.includes(email))
    .map((line) => line.slice(line.indexOf('본문=')));
}

/** 그 주소로 간 메일 가운데 조건에 맞는 마지막 것에서 값을 꺼낸다 — 올 때까지 잠깐 기다린다 */
async function fromMail(
  email: string,
  pick: (body: string) => string | undefined,
): Promise<string> {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const found = mailBodies(email)
      .map(pick)
      .filter((value): value is string => Boolean(value))
      .at(-1);
    if (found) {
      return found;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(
    `서버 로그에 ${email}로 간 메일에서 값을 찾지 못했다: ${mailBodies(email).join(' / ')}`,
  );
}

/** 마지막 인증번호(여섯 자리 넘는 수). 이미 쓴 번호를 다시 읽지 않게 건너뛸 개수를 준다 */
export function codeFor(email: string, skip = 0): Promise<string> {
  return fromMail(email, (body) => {
    const codes = mailBodies(email)
      .map((text) => text.match(/(?<![\w#/-])\d{6,8}(?![\w-])/)?.[0])
      .filter(Boolean);
    return codes.length > skip && body.includes(codes.at(-1)!) ? codes.at(-1) : undefined;
  });
}

/** 활성화 링크의 # 뒤 코드 */
export function activationCodeFor(email: string): Promise<string> {
  return fromMail(email, (body) => body.match(/activate#([^\s"\\]+)/)?.[1]);
}

export interface Owner {
  email: string;
  name: string;
  organization: string;
}

/**
 * 가입해 소유자 계정의 패스키를 등록하고 로그인까지 한다 — 끝나면 로그인 뒤 첫 화면이다.
 * 가입의 마지막 단계(내 업무 계정 만들기)는 건너뛴다 — 그 단계는 가입 초대 흐름이 끝까지 간다.
 */
export async function signupOwnerAndLogin(page: Page, tag: string): Promise<Owner> {
  const owner: Owner = {
    email: `owner-${tag}@example.com`,
    name: `주인 ${tag.slice(-6)}`,
    organization: `시험 조직 ${tag.slice(-6)}`,
  };
  await page.goto('/signup');
  await page.getByLabel('이메일').fill(owner.email);
  await page.getByRole('button', { name: '번호 받기' }).click();
  await expect(page.getByText('번호를 보냈습니다')).toBeVisible();
  await page.getByLabel('인증번호').fill(await codeFor(owner.email));
  await page.getByRole('button', { name: '번호 확인' }).click();
  await expect(page.getByText('확인됨')).toBeVisible();
  await page.getByLabel('조직 이름').fill(owner.organization);
  await page.getByLabel('내 표시 이름').fill(owner.name);
  await page.getByLabel('이용약관에 동의합니다').check();
  await page.getByLabel('만 14세 이상입니다').check();
  await page.getByRole('button', { name: '가입', exact: true }).click();
  await page.getByRole('button', { name: '소유자 계정 패스키 등록' }).click();
  await page.getByLabel('복구 코드를 보관했습니다').check();
  await page.getByRole('button', { name: '다음' }).click();
  await page.getByRole('button', { name: '패스키로 로그인' }).click();
  // 가입의 마지막 단계(내 업무 계정 만들기)가 열린다 — 여기서는 만들지 않고 소유자 계정으로 첫 화면에 간다
  await expect(page.getByRole('heading', { name: '내 업무 계정 만들기' })).toBeVisible();
  await page.goto('/');
  await expect(page.getByRole('button', { name: '내 계정 메뉴' })).toBeVisible();
  return owner;
}

/** 그 화면에서 실패한 API 응답을 모은다 — 화면과 서버가 어긋난 곳을 찾으려고 */
export function collectFailures(page: Page): string[] {
  const failed: string[] = [];
  page.on('response', async (response) => {
    if (response.url().includes('/api/') && response.status() >= 400) {
      const body = await response.text().catch(() => '');
      failed.push(
        `${response.status()} ${response.request().method()} ${new URL(response.url()).pathname} ${body.slice(0, 300)}`,
      );
    }
  });
  return failed;
}

export interface Issued {
  memberEmail: string;
  memberName: string;
  activationCode: string;
}

/**
 * 조직 화면의 왼쪽 메뉴 링크 — 프로젝트 안(프로젝트 메뉴)에 있으면 먼저 첫 화면으로 나온다.
 * 소유자 계정은 프로젝트 안에서도 일하므로 창이 프로젝트 안에 있을 수 있다.
 */
export function orgMenuLink(page: Page, name: string) {
  const link = page
    .getByRole('navigation', { name: '왼쪽 메뉴' })
    .getByRole('link', { name, exact: true });
  return {
    async click() {
      if ((await link.count()) === 0) {
        await page.goto('/');
      }
      await link.click();
    },
  };
}

/** 소유자로 로그인한 창에서 사용자 관리 → 사용자 발급. 끝나면 새 계정의 사용자 상세(활성화 탭)에 있다 */
/**
 * 역할 켜기 — 조직 역할은 그 칸을 켜고, 프로젝트(이름이나 ID)를 주면 프로젝트 줄에서 그 프로젝트를 골라 역할을 켠다.
 * 「조직 구성원」은 늘 붙는 바탕이라 켤 것이 없다.
 */
async function turnOnRole(
  scope: Locator,
  roleLabel: string,
  project?: { label: string } | { value: string },
) {
  if (roleLabel === '조직 구성원') {
    return;
  }
  if (!project) {
    await scope.getByRole('checkbox', { name: roleLabel, exact: true }).check();
    return;
  }
  const add = scope.getByRole('button', { name: '프로젝트 더하기' });
  if (await add.count()) {
    await add.click();
  }
  const row = scope.getByRole('group', { name: '프로젝트 1' });
  await row.getByLabel('프로젝트', { exact: true }).selectOption(project);
  await row.getByRole('checkbox', { name: roleLabel, exact: true }).check();
}

/** projectName: 프로젝트 역할(예: 편집자)이면 발급 양식에서 프로젝트 줄을 더해 그 프로젝트에 켠다. */
export async function issueMember(
  page: Page,
  tag: string,
  roleLabel: string,
  projectName?: string,
): Promise<Issued> {
  await orgMenuLink(page, '사용자 관리').click();
  const table = page.getByRole('table', { name: '계정 표' });
  await expect(table.getByText('소유자 계정')).toBeVisible();
  const memberEmail = `writer-${tag}@example.com`;
  const memberName = `작성자 ${tag.slice(-6)}`;
  await page.getByRole('button', { name: '사용자 발급' }).click();
  await expect(page.getByRole('heading', { name: '사용자 발급' })).toBeVisible();
  await page.getByLabel('구성원 이름').fill(memberName);
  await page.getByLabel('이메일').fill(memberEmail);
  const issueDialog = page.getByRole('complementary', { name: '사용자 발급' });
  await expect(issueDialog.getByRole('button', { name: '발급', exact: true })).toBeEnabled();
  await turnOnRole(issueDialog, roleLabel, projectName ? { label: projectName } : undefined);
  await page.getByLabel(/다른 길로 확인함/).check();
  await shot(page, `사용자발급-옆패널-${tag.slice(-4)}`);
  await page.getByRole('button', { name: '발급', exact: true }).click();
  await expect(page.getByText('계정을 발급했습니다')).toBeVisible();
  await expect(page.getByRole('heading', { name: memberName })).toBeVisible();
  await expect(page.getByRole('tab', { name: '활성화 코드 · 로그인 수단' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  // 활성화 링크는 받은 사람의 메일로 간다(로컬은 서버 로그) — 화면은 코드를 보이지 않는다
  return { memberEmail, memberName, activationCode: await activationCodeFor(memberEmail) };
}

/**
 * 받은 사람의 창에서 활성화 → 패스키 등록 → 로그인. 끝나면 로그인 뒤 첫 화면이다.
 * standInForCheck: 서버에 활성화 코드 확인 연산이 아직 없을 때, 그 한 요청만 시험이 대신 답한다
 * (나머지 — 인증번호 · 패스키 등록 · 로그인 — 는 진짜 서버다). 서버에 그 연산이 오면 false로 돌린다.
 */
export async function activateMember(
  page: Page,
  issued: Issued,
  options: { standInForCheck: boolean },
): Promise<void> {
  if (options.standInForCheck) {
    await page.route('**/api/v1/auth/activation/check', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          valid: true,
          account_display: `${issued.memberName} (시험이 대신 답함)`,
        }),
      }),
    );
  }
  await page.goto(`/activate#${issued.activationCode}`);
  await expect(page.getByRole('heading', { name: '첫 접속(활성화)' })).toBeVisible();
  await page.getByRole('button', { name: '다음' }).click();
  await page.getByRole('button', { name: '번호 받기' }).click();
  await expect(page.getByText('번호를 보냈습니다')).toBeVisible();
  await page.getByLabel('인증번호').fill(await codeFor(issued.memberEmail));
  await page.getByRole('button', { name: '번호 확인' }).click();
  await expect(page.getByRole('heading', { name: '패스키 등록' })).toBeVisible();
  await page.getByRole('button', { name: '패스키 등록' }).click();
  await expect(page.getByRole('heading', { name: '로그인' })).toBeVisible();
  await page.getByRole('button', { name: '패스키로 로그인' }).click();
  await expect(page.getByRole('button', { name: '내 계정 메뉴' })).toBeVisible();
}

/** 소유자의 창에서 그 계정의 사용자 상세 → 역할 주기(조직 범위의 역할). 끝나면 표에 그 역할이 있다 */
export async function grantOrgRole(page: Page, memberName: string, roleLabel: string) {
  await grantRole(page, memberName, roleLabel);
}

/** 사용자 상세에서 프로젝트 범위 역할을 준다. */
export async function grantProjectRole(
  page: Page,
  memberName: string,
  roleLabel: string,
  projectId: string,
) {
  await grantRole(page, memberName, roleLabel, projectId);
}

async function grantRole(page: Page, memberName: string, roleLabel: string, projectId?: string) {
  await orgMenuLink(page, '사용자 관리').click();
  await page
    .getByRole('table', { name: '계정 표' })
    .getByRole('link', { name: memberName })
    .click();
  await expect(page.getByRole('heading', { name: memberName })).toBeVisible();
  await page.getByRole('tab', { name: /^역할/ }).click();
  await page.getByRole('button', { name: '역할 주기' }).click();
  const card = page.getByRole('region', { name: '역할 주기' });
  await turnOnRole(card, roleLabel, projectId ? { value: projectId } : undefined);
  await saveRoleWithPasskey(page, card, '/api/v1/org/role-grants');
  await expect(page.getByText('역할을 주었습니다')).toBeVisible();
  await expect(
    page.getByRole('table', { name: '역할 할당 표' }).getByText(roleLabel, { exact: true }),
  ).toBeVisible();
}

/** 역할 저장은 도전값 → 패스키 승인 → 같은 입력과 승인 ID의 순서로 보낸다. */
export async function saveRoleWithPasskey(
  page: Page,
  card: Locator,
  endpoint: string,
  button = '저장',
) {
  const challenge = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === '/api/v1/approval-challenges' &&
      response.request().method() === 'POST',
  );
  const approval = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === '/api/v1/approvals' &&
      response.request().method() === 'POST',
  );
  const write = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === endpoint && response.request().method() === 'POST',
  );
  await card.getByRole('button', { name: button, exact: true }).click();
  const challenged = await challenge;
  expect(challenged.status()).toBe(201);
  expect(challenged.request().postDataJSON().request_digest).toMatch(/^[a-f0-9]{64}$/);
  const confirmed = await approval;
  expect(confirmed.status()).toBe(201);
  const saved = await write;
  expect(saved.status()).toBe(
    endpoint.endsWith('/revoke') || endpoint.endsWith('/replace') ? 200 : 201,
  );
  expect(saved.request().postDataJSON().approval_id).toBe((await confirmed.json()).id);
}

/** 프로젝트를 만들면 대시보드가 첫 화면이다 — 확인한 뒤 왼쪽 메뉴로 요구사항에 들어간다 */
export async function enterRequirements(page: Page) {
  await expect(page).toHaveURL(/\/projects\/[^/]+$/);
  await expect(page.getByRole('heading', { name: '프로젝트 대시보드' })).toBeVisible();
  await page.getByRole('link', { name: '요구사항', exact: true }).first().click();
  await expect(page).toHaveURL(/\/projects\/[^/]+\/requirements$/);
}

/** 위 막대의 테마 고르기에서 모양(밝게 · 어둡게 · 기기 따름)이나 색 테마를 고르고 닫는다 */
export async function pickTheme(page: Page, label: string) {
  await page.getByRole('button', { name: '테마 고르기', exact: true }).click();
  await page.getByRole('radio', { name: label, exact: true }).check({ force: true });
  await page.keyboard.press('Escape');
}
