import { expect, test, type Page } from '@playwright/test';
import {
  activateMember,
  addVirtualAuthenticator,
  issueMember,
  shot,
  signupOwnerAndLogin,
} from './helpers';

// 진짜 서버로 도는 줄 — 프로그램의 인가 요청 → 동의(패스키 다시 확인) → 프로그램으로 돌아감 →
// 프로젝트 설정의 에이전트 연결 탭에서 보고 → 끊기까지.

const ROLE = process.env.MLAA_E2E_MEMBER_ROLE ?? '조직 관리자';
const CLIENT = '0199a5c0-0000-7000-8000-000000000001';
const BACK = 'http://127.0.0.1:51234/callback';

/** 이름 없는 조작 · 그림의 수 */
const unnamed = (page: Page) =>
  page.evaluate(
    () =>
      [...document.querySelectorAll('button, a[href], input, select, textarea, img')].filter(
        (el) => {
          if (el.closest('[aria-hidden="true"]') || (el as HTMLInputElement).type === 'hidden')
            return false;
          const labels = [...((el as HTMLInputElement).labels ?? [])].map((l) => l.textContent);
          return ![el.getAttribute('aria-label'), el.getAttribute('alt'), el.textContent, ...labels]
            .join('')
            .trim();
        },
      ).length,
  );

test('에이전트의 연결 요청을 패스키로 허락하고, 설정에서 보고 끊는다', async ({
  page,
  context,
  browser,
  baseURL,
}) => {
  test.setTimeout(240_000);
  const tag = String(Date.now());
  await addVirtualAuthenticator(context, page);
  await signupOwnerAndLogin(page, tag);
  const issued = await issueMember(page, tag, ROLE);
  const own = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const member = await own.newPage();
  await addVirtualAuthenticator(own, member);
  await activateMember(member, issued, { standInForCheck: false });
  await member.getByRole('button', { name: '프로젝트 만들기' }).click();
  const projectName = `에이전트 연결 ${tag.slice(-6)}`;
  await member.getByLabel('프로젝트 이름').fill(projectName);
  await member.getByRole('button', { name: '만들기', exact: true }).click();
  await member.waitForURL(/\/projects\/[0-9a-f-]{36}/);
  const projectId = new URL(member.url()).pathname.split('/')[2]!;

  // 연결이 없을 때 — 연결하는 법 판이 펼쳐져 있다
  await member.goto(`/projects/${projectId}/settings?tab=agents`);
  const guide = member.locator('details', { has: member.getByText('연결하는 법') });
  await expect(guide).toHaveAttribute('open', '');
  await expect(guide.getByRole('heading', { name: '연결하는 차례' })).toBeVisible();
  await shot(member, 'PG-SET-01-T3-연결0');
  expect(await unnamed(member)).toBe(0);

  // 돌아갈 주소는 프로그램이 여는 것 — 여기서는 가로채 받는다
  await own.route(`${BACK}**`, (route) =>
    route.fulfill({ contentType: 'text/plain; charset=utf-8', body: '돌아옴' }),
  );
  const authorize = new URLSearchParams({
    response_type: 'code',
    client_id: CLIENT,
    redirect_uri: BACK,
    scope: 'mcp:read mcp:write',
    state: tag,
    code_challenge: 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
    code_challenge_method: 'S256',
    resource: `${baseURL}/api/mcp/p/${projectId}`,
  });
  await member.goto(`/api/oauth2/authorize?${authorize.toString()}`);
  // 바깥 주소에서 처음 여는 창이라 첫 불러오기를 넉넉히 기다린다
  await expect(member.getByRole('heading', { name: '에이전트 연결 동의' })).toBeVisible({
    timeout: 30_000,
  });
  await expect(member.getByText(projectName)).toBeVisible();
  await expect(member.getByText('127.0.0.1:51234')).toBeVisible();
  // 범위는 미리 켜 두지 않는다
  await member.getByRole('button', { name: '패스키로 확인하고 허락' }).click();
  await expect(member.getByText('연결에 줄 범위를 골라 주세요')).toBeVisible();
  // 범위 고르기 · 허락 · 끊기는 키보드로 한다
  await member.getByRole('checkbox', { name: /^쓰기/ }).focus();
  await member.keyboard.press('Space');
  await expect(member.getByRole('checkbox', { name: /^읽기/ })).toBeChecked();
  await expect(member.getByText('연결에 줄 범위를 골라 주세요')).toBeHidden();
  await member.getByLabel('연결 이름').fill('노트북');
  await shot(member, 'PG-EXT-01');
  expect(await unnamed(member)).toBe(0);
  await member.getByRole('button', { name: '패스키로 확인하고 허락' }).focus();
  await member.keyboard.press('Enter');
  await member.waitForURL(new RegExp(`^${BACK}\\?code=.+state=${tag}`));

  await member.goto(`/projects/${projectId}/settings?tab=agents`);
  const table = member.getByRole('table', { name: '내 에이전트 연결' });
  await expect(table.getByText('노트북')).toBeVisible();
  await expect(table.getByText('읽기 · 쓰기')).toBeVisible();
  // 연결이 하나라도 있으면 — 연결하는 법 판은 접힌 한 줄
  await expect(
    member.locator('details', { has: member.getByText('연결하는 법') }),
  ).not.toHaveAttribute('open');
  await shot(member, 'PG-SET-01-T3');
  expect(await unnamed(member)).toBe(0);
  await member.getByRole('button', { name: '노트북 연결 끊기' }).focus();
  await member.keyboard.press('Enter');
  const confirm = member.getByRole('alertdialog');
  await expect(confirm).toBeFocused();
  await expect(confirm).toContainText(projectName);
  await shot(member, 'PG-SET-01-T3-끊기확인');
  await member.keyboard.press('Tab');
  await expect(confirm.getByRole('button', { name: '끊기', exact: true })).toBeFocused();
  await member.keyboard.press('Enter');
  await expect(member.getByText('연결을 끊었습니다')).toBeVisible();
  await expect(table.getByText('철회됨')).toBeVisible();
  await own.close();
});
