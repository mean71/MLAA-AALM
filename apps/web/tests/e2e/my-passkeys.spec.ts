import { expect, test } from '@playwright/test';
import { collectFailures, shot, signupOwnerAndLogin } from './helpers';

// 내 패스키 — 로그인한 사람이 보안 설정에서 새 기기의 패스키를 더하고(지금 패스키로 다시 확인 → 새 기기의 패스키 창),
// 그 새 기기로 다른 창에서 로그인한 뒤, 옛 기기의 패스키를 지운다. 마지막 하나는 지울 수 없다.
// 「새 기기」는 가상 인증기 둘로 흉내 낸다: 다시 확인은 옛 기기가 하고, 등록 선택지를 받는 순간 옛 기기를 빼고 새 기기를 단다.

const AUTHENTICATOR = {
  protocol: 'ctap2',
  transport: 'internal',
  hasResidentKey: true,
  hasUserVerification: true,
  isUserVerified: true,
  automaticPresenceSimulation: true,
} as const;

test('로그인한 사람이 새 기기의 패스키를 더해 그 기기로 로그인하고 옛 패스키를 지운다', async ({
  page,
  context,
  browser,
}) => {
  const cdp = await context.newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  const old = await cdp.send('WebAuthn.addVirtualAuthenticator', { options: AUTHENTICATOR });
  const failed = collectFailures(page);
  await signupOwnerAndLogin(page, `key-${Date.now()}`);

  // 프로필 메뉴 › 내 계정 → 보안 설정
  await page.getByRole('button', { name: '내 계정 메뉴' }).click();
  await page.getByRole('link', { name: '내 계정' }).click();
  await expect(page).toHaveURL(/\/me$/);
  await page.getByRole('link', { name: '보안 설정' }).click();
  await expect(page).toHaveURL(/\/me\?tab=security$/);
  const keys = page.getByRole('table', { name: '패스키' });
  await expect(keys.getByText('마지막 하나라 지울 수 없음')).toBeVisible();
  await shot(page, '내-패스키-하나');

  // 더하기 — 등록 선택지를 받는 순간(다시 확인이 끝난 뒤) 옛 기기를 빼고 새 기기를 단다
  let laptop: string | null = null;
  await page.route('**/api/v1/me/passkeys/options', async (route) => {
    await cdp.send('WebAuthn.removeVirtualAuthenticator', {
      authenticatorId: old.authenticatorId,
    });
    laptop = (await cdp.send('WebAuthn.addVirtualAuthenticator', { options: AUTHENTICATOR }))
      .authenticatorId;
    await route.continue();
  });
  await page.getByRole('button', { name: '패스키 더하기' }).click();
  await expect(page.getByText(/같은 PC의 에이전트도/)).toBeVisible();
  await page.getByLabel(/기기 이름/).fill('발표 노트북');
  await shot(page, '내-패스키-더하기');
  const approvals = page.waitForResponse(
    (response) => new URL(response.url()).pathname === '/api/v1/approvals',
  );
  const saved = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === '/api/v1/me/passkeys' &&
      response.request().method() === 'POST',
  );
  await page.getByRole('button', { name: '패스키 등록' }).click();
  expect((await approvals).status()).toBe(201);
  expect((await saved).status()).toBe(201);
  await expect(page.getByText('패스키를 더했습니다')).toBeVisible();
  await expect(keys.getByRole('row')).toHaveCount(3);
  await expect(keys).toContainText('발표 노트북');
  await page.unroute('**/api/v1/me/passkeys/options');
  await shot(page, '내-패스키-둘');

  // 새 기기로 다른 창에서 로그인한다 — 같은 계정
  expect(laptop).not.toBeNull();
  const { credentials } = await cdp.send('WebAuthn.getCredentials', {
    authenticatorId: laptop!,
  });
  expect(credentials).toHaveLength(1);
  const other = await browser.newContext({ baseURL: page.url(), locale: 'ko-KR' });
  const second = await other.newPage();
  const cdp2 = await other.newCDPSession(second);
  await cdp2.send('WebAuthn.enable');
  const added = await cdp2.send('WebAuthn.addVirtualAuthenticator', { options: AUTHENTICATOR });
  await cdp2.send('WebAuthn.addCredential', {
    authenticatorId: added.authenticatorId,
    credential: credentials[0],
  });
  await second.goto(new URL('/login', page.url()).toString());
  await second.getByRole('button', { name: '패스키로 로그인' }).click();
  await expect(second.getByRole('button', { name: '내 계정 메뉴' })).toBeVisible();
  await other.close();

  // 옛 기기의 패스키를 지운다 — 다시 확인은 남은 새 기기가 한다
  await page.getByRole('button', { name: '이름 없음 지우기' }).click();
  const ask = page.getByRole('group', { name: /남는 패스키 1개/ });
  await expect(ask).toBeVisible();
  await shot(page, '내-패스키-지우기-확인');
  await ask.getByRole('button', { name: '지우기' }).click();
  await expect(page.getByText('패스키를 지웠습니다')).toBeVisible();
  await expect(keys.getByRole('row')).toHaveCount(2);
  await expect(keys.getByText('마지막 하나라 지울 수 없음')).toBeVisible();
  const log = page.getByRole('table', { name: '바뀐 일' });
  await expect(log).toContainText('패스키 「이름 없음」를 지움');
  await expect(log).toContainText('패스키 「발표 노트북」를 더함');
  await shot(page, '내-패스키-지운-뒤');

  // 로그인 전 내 계정 401 · 아직 게시하지 않은 고지 문서 404는 로그인 화면이 늘 받는 응답이라 뺀다
  expect(
    failed.filter(
      (line) =>
        !/^401 GET \/api\/v1\/me /.test(line) &&
        !/^404 GET \/api\/v1\/public\/legal-documents /.test(line),
    ),
  ).toEqual([]);
});
