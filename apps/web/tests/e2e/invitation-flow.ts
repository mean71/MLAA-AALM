import { expect, test, type Browser, type Locator, type Page } from '@playwright/test';
import { codeFor, shot } from './helpers';

// 가입 초대 흐름 — 서비스 관리자의 창(패스키를 가진 창)에서 이어 돈다.
// 가입 문을 초대만으로 낮추고 → 초대를 만들어 링크를 한 번 보고 → 받은 사람이 다른 창에서 그 링크로 가입 · 로그인 →
// 내 업무 계정을 만들어 그 계정의 패스키를 따로 등록하고(첫 접속) 업무 계정으로 첫 프로젝트를 만든다 →
// 목록에 쓰임으로 보이고 → 쓴 초대와 회수한 초대로는 가입하지 못한다 → 가입 문을 본인 패스키로 다시 연다.
// 기한이 지난 초대의 거부는 서버 통합 시험이 본다(흐름 시험은 시각을 옮기지 못한다).

const CODE_REFUSED = '초대 코드를 쓸 수 없습니다';

/** 가입 문을 바꾼다 — 낮추는 바꿈은 바로, 올리는 바꿈은 본인 패스키로 다시 확인 */
async function setGate(page: Page, label: string, reason: string, passkey: boolean) {
  const door = page.getByRole('region', { name: '가입 문' });
  await door.getByRole('button', { name: '편집' }).click();
  await door.getByLabel(label).check();
  await door.getByLabel('사유').fill(reason);
  await door.getByRole('button', { name: '저장' }).click();
  await door
    .getByRole('button', { name: passkey ? '패스키로 바꾸기' : '바꾸기', exact: true })
    .click();
  await expect(door.getByText('바꿨습니다')).toBeVisible();
}

/** 초대 하나를 만들고 한 번 보이는 링크를 읽은 뒤 그 칸을 닫는다 */
async function makeInvitation(page: Page, memo: string): Promise<string> {
  await page.getByRole('button', { name: '초대 만들기' }).click();
  const form = page.getByRole('form', { name: '초대 만들기' });
  await form.getByLabel(/받는 사람 메모/).fill(memo);
  await form.getByRole('button', { name: '만들기' }).click();
  const once = page.getByRole('region', { name: '초대 링크와 코드' });
  await expect(once).toBeVisible();
  const link = (await once.getByRole('definition').first().innerText()).trim();
  expect(link).toMatch(/\/signup#\S{40,}$/);
  return link;
}

function row(table: Locator, memo: string): Locator {
  return table.getByRole('row').filter({ hasText: memo });
}

/** 그 창에서 가입 요청을 직접 보낸다 — 초대 판정은 인증번호 확인보다 먼저라 가짜 확인 값으로도 초대의 거부를 본다 */
async function signupRefusal(page: Page, link: string, email: string): Promise<string> {
  await page.goto(link);
  await expect(page.getByRole('heading', { name: '가입', exact: true })).toBeVisible();
  return page.evaluate(
    async ({ code, address }) => {
      const xsrf = document.cookie.match(/XSRF-TOKEN=([^;]+)/)?.[1] ?? '';
      const response = await fetch('/api/v1/auth/signup', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': crypto.randomUUID(),
          'X-XSRF-TOKEN': decodeURIComponent(xsrf),
        },
        body: JSON.stringify({
          email: address,
          organization_name: '거부될 조직',
          display_name: '거부될 사람',
          flow_token: crypto.randomUUID(),
          email_code_id: crypto.randomUUID(),
          age_confirmed: true,
          invitation_code: code,
          consents: [
            { item: '이용약관 동의', legal_kind: '이용약관', legal_version: 1, choice: '동의' },
            {
              item: '개인정보 처리방침 고지 확인',
              legal_kind: '개인정보 처리방침',
              legal_version: 1,
              choice: '동의',
            },
            { item: '만 14세 이상 자기 확인', choice: '동의' },
          ],
        }),
      });
      const body = (await response.json()) as { detail?: string };
      return `${response.status} ${body.detail ?? ''}`;
    },
    { code: link.slice(link.indexOf('#') + 1), address: email },
  );
}

export async function invitationFlow(page: Page, browser: Browser) {
  test.setTimeout(300_000);
  const tag = String(Date.now()).slice(-6);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/ops/invitations');
  await setGate(page, '초대만 — 가입 초대로만 가입', '흐름 시험 — 초대로만 받기', false);

  await page.getByRole('tab', { name: '가입 초대' }).click();
  await expect(page.getByText(/아직 만든 초대가 없습니다/)).toBeVisible();
  await shot(page, '초대-01-빈-목록');

  await page.getByRole('button', { name: '초대 만들기' }).click();
  await shot(page, '초대-02-만들기-칸');
  await page.getByRole('button', { name: '취소' }).click();
  const used = `첫 고객 ${tag}`;
  const revoked = `회수할 초대 ${tag}`;
  const usedLink = await makeInvitation(page, used);
  await shot(page, '초대-03-링크-한-번');
  await page
    .getByRole('region', { name: '초대 링크와 코드' })
    .getByRole('button', { name: '닫기' })
    .click();
  const revokedLink = await makeInvitation(page, revoked);
  await page
    .getByRole('region', { name: '초대 링크와 코드' })
    .getByRole('button', { name: '닫기' })
    .click();
  const table = page.getByRole('table', { name: '가입 초대 표' });
  await expect(row(table, used)).toContainText('안 쓰임');
  await expect(row(table, used)).toContainText('운영 담당');
  // 목록에는 링크 · 코드의 원문이 없다
  await expect(table.getByText(usedLink.slice(usedLink.indexOf('#') + 1))).toHaveCount(0);

  // 받은 사람의 창 — 가입 문이 초대만이어도 링크로 가입해 로그인까지 간다
  const guestContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const guest = await guestContext.newPage();
  // 가상 인증기를 번호와 함께 만든다 — 업무 계정의 패스키를 따로 등록할 때 소유자 계정의 패스키를 빼 둔다
  const guestCdp = await guestContext.newCDPSession(guest);
  await guestCdp.send('WebAuthn.enable');
  const { authenticatorId: guestDevice } = await guestCdp.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2',
      transport: 'internal',
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
  const email = `invited-${tag}@example.com`;
  await guest.goto(usedLink);
  await expect(guest.getByLabel('초대 코드')).toHaveValue(
    usedLink.slice(usedLink.indexOf('#') + 1),
  );
  await shot(guest, '초대-04-받은-사람-가입');
  await guest.getByLabel('이메일').fill(email);
  await guest.getByRole('button', { name: '번호 받기' }).click();
  await expect(guest.getByText('번호를 보냈습니다')).toBeVisible();
  await guest.getByLabel('인증번호').fill(await codeFor(email));
  await guest.getByRole('button', { name: '번호 확인' }).click();
  await expect(guest.getByText('확인됨')).toBeVisible();
  await guest.getByLabel('조직 이름').fill(`초대받은 조직 ${tag}`);
  await guest.getByLabel('내 표시 이름').fill(`초대받은 사람 ${tag}`);
  await guest.getByLabel('이용약관에 동의합니다').check();
  await guest.getByLabel('만 14세 이상입니다').check();
  await guest.getByRole('button', { name: '가입', exact: true }).click();
  await guest.getByRole('button', { name: '소유자 계정 패스키 등록' }).click();
  await guest.getByLabel('복구 코드를 보관했습니다').check();
  await guest.getByRole('button', { name: '다음' }).click();
  await guest.getByRole('button', { name: '패스키로 로그인' }).click();

  // ⑤ 내 업무 계정 만들기 — 소유자 계정으로 로그인하면 가입의 마지막 단계가 열린다
  await expect(guest.getByRole('heading', { name: '내 업무 계정 만들기' })).toBeVisible();
  await expect(guest.getByText('아직 없음')).toBeVisible();
  await expect(guest.getByText(`초대받은 조직 ${tag} · 패스키 등록됨`)).toBeVisible();
  await expect(
    guest.getByText(/권한을 받지 않은 프로젝트의 설정 · 보관은 하지 못합니다/),
  ).toBeVisible();
  await shot(guest, '초대-05-받은-사람-내-업무-계정');
  await guest.setViewportSize({ width: 360, height: 780 });
  expect(
    await guest.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBeLessThanOrEqual(1);
  await shot(guest, '초대-05b-내-업무-계정-휴대폰');
  await guest.setViewportSize({ width: 1440, height: 900 });
  // 발급은 되고 연결이 끊긴 경우 — 연결 요청 한 번만 시험이 실패로 답한다(발급은 진짜 서버가 한다)
  await guest.route('**/api/v1/org/accounts/*/link', (route) =>
    route.fulfill({ status: 503, contentType: 'application/problem+json', body: '{}' }),
  );
  await guest.getByRole('button', { name: '내 업무 계정 만들기' }).click();
  await expect(guest.getByText('만들어짐 · 연결 안 됨')).toBeVisible();
  await guest.unroute('**/api/v1/org/accounts/*/link');
  // 새로 고쳐 화면이 기억하던 것을 버려도 앞서 발급한 계정을 찾아 이름과 발급한 때로 보인다 — 저절로 잇지 않고 고르게 한다
  await guest.reload();
  await expect(guest.getByText('만들어짐 · 연결 안 됨')).toBeVisible();
  const resume = guest.getByRole('radio', { name: /연결 없음 .* 발급$/ });
  await expect(resume).toHaveCount(1);
  await expect(resume).not.toBeChecked();
  await expect(guest.getByRole('radio', { name: '새 업무 계정 만들기' })).not.toBeChecked();
  await expect(guest.getByRole('button', { name: '내 업무 계정 만들기' })).toHaveCount(0);
  await shot(guest, '초대-05c0-업무-계정-연결-이어-가기');
  await resume.check();
  await guest.getByRole('button', { name: '고른 계정 연결' }).click();
  await expect(guest.getByText('만들어짐 · 패스키 없음')).toBeVisible();
  // 계정은 소유자 계정과 업무 계정 둘뿐이다
  expect((await (await guest.request.get('/api/v1/org/accounts')).json()).total).toBe(2);
  await shot(guest, '초대-05c-업무-계정-만들어짐');

  // 업무 계정의 패스키는 따로 등록한다 — 한 창의 가상 인증기에 두 계정의 패스키가 같이 있으면 로그인 때
  // 어느 계정인지 고르는 창이 뜨므로, 소유자 계정의 패스키는 다른 기기에 있는 것으로 치고 빼 둔다
  const { credentials: ownerKeys } = await guestCdp.send('WebAuthn.getCredentials', {
    authenticatorId: guestDevice,
  });
  expect(ownerKeys).toHaveLength(1);
  await guestCdp.send('WebAuthn.removeCredential', {
    authenticatorId: guestDevice,
    credentialId: ownerKeys[0].credentialId,
  });
  // 소유자 계정에서 로그아웃하고 첫 접속 화면으로 — 확인 코드는 화면이 넘긴다(메일로 가지 않는다)
  await guest.getByRole('button', { name: '업무 계정 패스키 등록' }).click();
  await expect(guest.getByRole('heading', { name: '첫 접속(활성화)' })).toBeVisible();
  await shot(guest, '초대-05d-업무-계정-첫-접속');
  await guest.getByRole('button', { name: '다음' }).click();
  await guest.getByRole('button', { name: '번호 받기' }).click();
  await expect(guest.getByText('번호를 보냈습니다')).toBeVisible();
  // 가입 때 받은 번호(하나)는 건너뛴다
  await guest.getByLabel('인증번호').fill(await codeFor(email, 1));
  await guest.getByRole('button', { name: '번호 확인' }).click();
  await expect(guest.getByRole('heading', { name: '패스키 등록' })).toBeVisible();
  await guest.getByRole('button', { name: '패스키 등록' }).click();
  await expect(guest.getByRole('heading', { name: '로그인' })).toBeVisible();
  await guest.getByRole('button', { name: '패스키로 로그인' }).click();
  const guestMenu = guest.getByRole('button', { name: '내 계정 메뉴' });
  await expect(guestMenu).toBeVisible();
  // 업무 계정으로 로그인했다 — 따로 켠 「프로젝트 만들기」 하나만 가진 계정
  const me = await (await guest.request.get('/api/v1/me')).json();
  expect(me.kind).toBe('작업');
  const mine = await (await guest.request.get('/api/v1/me/permissions')).json();
  expect(mine.actions).toEqual(['P-PROJECT-CREATE']);
  expect(mine.action_sources).toEqual({ 'P-PROJECT-CREATE': ['직접'] });
  await shot(guest, '초대-05e-업무-계정-첫-화면');

  // 첫 프로젝트 — 만든 업무 계정이 그 프로젝트의 관리자가 된다
  await guest.getByRole('button', { name: '프로젝트 만들기' }).click();
  await guest.getByLabel('프로젝트 이름').fill(`첫 프로젝트 ${tag}`);
  await guest.getByRole('button', { name: '만들기', exact: true }).click();
  await expect(guest).toHaveURL(/\/projects\/[^/]+\/requirements$/);
  const firstProject = new URL(guest.url()).pathname.split('/')[2];
  const members = await (
    await guest.request.get(`/api/v1/projects/${firstProject}/members`)
  ).json();
  expect(
    members.items.map((item: { id: string; role_id: string }) => `${item.id}=${item.role_id}`),
  ).toContain(`${me.id}=00000000-0000-7000-8000-0000000000a4`);
  await shot(guest, '초대-05f-업무-계정-첫-프로젝트');
  await guestContext.close();

  // 쓴 초대는 쓰임으로 보이고 회수 단추가 없다
  await page.reload();
  await page.getByRole('tab', { name: '가입 초대' }).click();
  await expect(row(table, used)).toContainText('쓰임');
  await expect(row(table, used).getByRole('button')).toHaveCount(0);

  // 회수 — 이유를 적고 한 번 확인받는다
  await row(table, revoked)
    .getByRole('button', { name: /초대 회수$/ })
    .click();
  const revokeForm = page.getByRole('form', { name: '초대 회수' });
  await revokeForm.getByLabel('회수 이유').fill('흐름 시험 — 잘못 만든 초대');
  await revokeForm.getByRole('button', { name: '회수', exact: true }).click();
  await expect(revokeForm.getByText(/되돌릴 수 없습니다/)).toBeVisible();
  await shot(page, '초대-06-회수-확인');
  await revokeForm.getByRole('button', { name: '회수하기' }).click();
  await expect(page.getByText('회수했습니다')).toBeVisible();
  await expect(row(table, revoked)).toContainText('회수됨');
  await expect(row(table, revoked)).toContainText('흐름 시험 — 잘못 만든 초대');
  await shot(page, '초대-07-목록');

  // 상태로 거른다
  await page.getByLabel('상태').selectOption('회수됨');
  await expect(row(table, revoked)).toBeVisible();
  await expect(row(table, used)).toHaveCount(0);
  await page.getByLabel('상태').selectOption('');

  // 쓴 초대 · 회수한 초대로는 가입하지 못한다
  const strangerContext = await browser.newContext();
  const stranger = await strangerContext.newPage();
  expect(await signupRefusal(stranger, usedLink, `again-${tag}@example.com`)).toBe(
    `422 ${CODE_REFUSED}`,
  );
  expect(await signupRefusal(stranger, revokedLink, `revoked-${tag}@example.com`)).toBe(
    `422 ${CODE_REFUSED}`,
  );
  await strangerContext.close();

  // 휴대폰 폭 — 표는 카드로 쌓이고 가로로 넘치지 않는다
  await page.setViewportSize({ width: 360, height: 780 });
  await expect(row(table, revoked)).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);
  await shot(page, '초대-08-목록-휴대폰');
  await page.setViewportSize({ width: 1440, height: 900 });

  // 뒤의 시험이 초대 없이 가입하도록 가입 문을 다시 연다
  await page.getByRole('tab', { name: '가입 문 · 운영 제어' }).click();
  await setGate(page, '열림 — 초대 없이 가입', '흐름 시험 — 가입 다시 받기(초대 뒤)', true);
  expect((await (await page.request.get('/api/v1/public/signup-gate')).json()).gate).toBe('열림');
}
