import { expect, test, type Page } from '@playwright/test';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

// 진짜 서버로 도는 첫 줄 — 가입 문 → 인증번호 → 가입 → 패스키 등록 → 복구 코드 → 로그인 → 내 계정 → 로그아웃.
// 패스키는 브라우저의 가상 인증기(소프트웨어)로 한다. 인증번호는 서버가 메일을 보내지 않고 로그에 찍으므로
// 서버 로그 파일(MLAA_E2E_SERVER_LOG)에서 읽는다.

const SERVER_LOG = process.env.MLAA_E2E_SERVER_LOG;
const SHOTS = process.env.MLAA_E2E_SHOTS;

async function shot(page: Page, name: string) {
  if (SHOTS) {
    mkdirSync(SHOTS, { recursive: true });
    await page.screenshot({ path: join(SHOTS, `${name}.png`) });
  }
}

/** 서버 로그에서 그 주소로 간 마지막 메일의 인증번호를 읽는다 */
async function codeFor(email: string): Promise<string> {
  if (!SERVER_LOG) {
    throw new Error('MLAA_E2E_SERVER_LOG(서버 로그 파일)를 주어야 인증번호를 읽는다');
  }
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const line = readFileSync(SERVER_LOG, 'utf8')
      .split('\n')
      .filter((text) => text.includes('메일(보내지 않음)') && text.includes(email))
      .at(-1);
    const code = line?.slice(line.indexOf('본문=')).match(/\d{6,}/)?.[0];
    if (code) {
      return code;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`서버 로그에 ${email}의 인증번호가 없다`);
}

test('가입해 패스키를 등록하고 로그인한 뒤 로그아웃한다', async ({ page, context }) => {
  // 가상 인증기 — 기기가 계정을 찾아 주는 패스키, 사용자 확인됨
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

  const stamp = Date.now();
  const email = `e2e-${stamp}@example.com`;
  const name = `시험 ${String(stamp).slice(-6)}`;
  const failed: string[] = [];
  page.on('response', (response) => {
    if (response.url().includes('/api/') && response.status() >= 400) {
      failed.push(`${response.status()} ${response.request().method()} ${response.url()}`);
    }
  });

  // ① 가입 양식
  await page.goto('/signup');
  await expect(page.getByRole('heading', { name: '가입', exact: true })).toBeVisible();
  await expect(page.getByLabel('이메일')).toBeVisible();
  // 동의 칸 아래 약관 보기는 새 창으로 열고, 바닥에는 공개 화면과 같은 약관 링크가 있다
  for (const name of [/이용약관 보기/, /개인정보 처리방침 보기/]) {
    await expect(page.getByRole('link', { name })).toHaveAttribute('target', '_blank');
  }
  await expect(page.getByRole('contentinfo').getByRole('link', { name: '이용약관' })).toBeVisible();
  await shot(page, '진짜-01-가입-양식');
  await page.getByLabel('이메일').fill(email);
  await page.getByRole('button', { name: '번호 받기' }).click();
  await expect(page.getByText('번호를 보냈습니다')).toBeVisible();
  await page.getByLabel('인증번호').fill(await codeFor(email));
  await page.getByRole('button', { name: '번호 확인' }).click();
  await expect(page.getByText('확인됨')).toBeVisible();
  await page.getByLabel('조직 이름').fill(`시험 조직 ${String(stamp).slice(-6)}`);
  await page.getByLabel('내 표시 이름').fill(name);

  // 다른 창에 갔다 돌아온다 — 내 계정 조회를 다시 읽어도 넣던 값과 단계가 남아야 한다
  const meAgain = page.waitForResponse(
    (response) => new URL(response.url()).pathname === '/api/v1/me',
  );
  await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')));
  await meAgain;
  await expect(page.getByLabel('내 표시 이름')).toHaveValue(name);
  await expect(page.getByText('확인됨')).toBeVisible();
  await page.getByLabel('이용약관에 동의합니다').check();
  await page.getByLabel('만 14세 이상입니다').check();
  await shot(page, '진짜-02-가입-확인됨');
  await page.getByRole('button', { name: '가입', exact: true }).click();

  // ② 소유자 계정 패스키
  await expect(page.getByRole('heading', { name: '소유자 계정 패스키 등록' })).toBeVisible();
  await shot(page, '진짜-03-패스키-등록');
  await page.getByRole('button', { name: '소유자 계정 패스키 등록' }).click();

  // ③ 복구 코드
  await expect(page.getByRole('heading', { name: '복구 코드 보관' })).toBeVisible();
  await shot(page, '진짜-04-복구-코드');
  await page.getByLabel('복구 코드를 보관했습니다').check();
  await page.getByRole('button', { name: '다음' }).click();

  // 로그인
  await expect(page.getByRole('heading', { name: '로그인' })).toBeVisible();
  // 다른 길 — 서비스 소개 링크, 복구 신청은 화면이 열리기 전이라 링크가 아닌 「준비 중」 글
  await expect(page.getByRole('link', { name: '서비스 소개' })).toHaveAttribute('href', '/');
  await expect(page.getByText('준비 중')).toBeVisible();
  await shot(page, '진짜-05-로그인');
  await page.getByRole('button', { name: '패스키로 로그인' }).click();

  // ⑤ 내 업무 계정 만들기 — 소유자 계정으로 로그인하면 가입의 마지막 단계가 열린다
  await expect(page.getByRole('heading', { name: '내 업무 계정 만들기' })).toBeVisible();
  await expect(page).toHaveURL(/\/signup\?step=work-account$/);
  await expect(page.getByText('아직 없음')).toBeVisible();
  await expect(
    page.getByText(/권한을 받지 않은 프로젝트의 설정 · 보관은 하지 못합니다/),
  ).toBeVisible();
  await shot(page, '진짜-05b-내-업무-계정-만들기');
  // 이 흐름에서는 만들지 않고 소유자 계정으로 첫 화면에 간다(만드는 길은 가입 초대 흐름이 끝까지 간다)
  await page.getByRole('button', { name: '나중에 하기' }).click();
  await expect(page).toHaveURL(/\/$/);
  // 돌아오는 길 — 사용자 관리의 안내가 같은 단계로 보낸다
  await page.goto('/org/users');
  await page.getByRole('link', { name: '내 업무 계정 만들기' }).click();
  await expect(page.getByRole('heading', { name: '내 업무 계정 만들기' })).toBeVisible();
  await page.getByRole('button', { name: '나중에 하기' }).click();

  // 로그인 뒤 — 상단 바에 내 계정
  const account = page.getByRole('button', { name: '내 계정 메뉴' });
  await expect(account).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
  await account.click();
  await expect(page.getByText(name).first()).toBeVisible();
  await expect(page.getByText(/시험 조직 \d+ · 소유자 계정/)).toBeVisible();
  await shot(page, '진짜-06-로그인-뒤-내-계정-메뉴');

  // 서비스 관리 입구는 조직의 계정에 열리지 않는다 — 없는 주소와 같은 화면, 메뉴에도 없다
  await page.goto('/ops');
  await expect(page.getByRole('heading', { name: '찾는 화면이 없습니다' })).toBeVisible();
  await expect(page.getByText('서비스 관리 화면은 준비 중입니다')).toHaveCount(0);
  await expect(
    page.getByRole('navigation', { name: '왼쪽 메뉴' }).getByRole('link', { name: /서비스 관리/ }),
  ).toHaveCount(0);
  await shot(page, '진짜-06b-조직-계정의-서비스-관리-주소');
  await page.goto('/');

  // 새로 고쳐도 로그인이 남는다(세션 쿠키)
  await page.reload();
  await expect(page.getByRole('button', { name: '내 계정 메뉴' })).toBeVisible();

  // 로그아웃
  await page.getByRole('button', { name: '내 계정 메뉴' }).click();
  await page.getByRole('button', { name: '로그아웃' }).click();
  await expect(page.getByRole('heading', { name: '로그인' })).toBeVisible();
  // 로그아웃 뒤 첫 주소는 주소를 바꾸지 않고 메인 페이지를, 다른 보호 화면은 로그인으로 돌려보낸다
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: /사람은 목표를/ })).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
  await page.goto('/org/users');
  await expect(page.getByRole('heading', { name: '로그인' })).toBeVisible();
  await expect(page).toHaveURL(/\/login\?next=%2Forg%2Fusers$/);
  await shot(page, '진짜-07-로그아웃-뒤');

  // 화면과 서버가 어긋난 곳을 찾기 위해 실패한 API 응답을 적는다
  // (아직 없는 연산의 404 · 로그인 전의 401 · 아직 게시하지 않은 운영 고지의 404는 빼고)
  const unexpected = failed.filter(
    (line) =>
      !/ 401 GET .*\/api\/v1\/me$/.test(` ${line}`) &&
      !/\/api\/v1\/projects/.test(line) &&
      !/^404 GET .*\/api\/v1\/public\/legal-documents\?kind=%EC%9A%B4%EC%98%81/.test(line),
  );
  console.log(`실패한 API 응답(전부): ${JSON.stringify(failed, null, 1)}`);
  expect(unexpected).toEqual([]);
});
