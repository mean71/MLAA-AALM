import { expect, test, type Browser, type Page } from '@playwright/test';
import {
  addVirtualAuthenticator,
  codeFor,
  collectFailures,
  shot,
  signupOwnerAndLogin,
} from './helpers';

// 진짜 서버로 도는 둘째 줄 — 가입한 소유자 → 사용자 관리 → 구성원 발급 → (받은 사람) 활성화 · 로그인 → 프로젝트 만들기.
// 소유자와 받은 사람은 창(브라우저 맥락)이 다르다: 패스키도 세션도 따로다.

interface Issued {
  memberEmail: string;
  activationCode: string;
}

/** 소유자로 가입 · 로그인한 뒤 구성원 한 사람을 발급한다 */
async function issueMember(page: Page, tag: string): Promise<Issued> {
  await signupOwnerAndLogin(page, tag);

  // 사용자 관리 — 소유자 계정이 한 줄 있다
  await page.getByRole('link', { name: '사용자 관리' }).click();
  const table = page.getByRole('table', { name: '계정 표' });
  await expect(table.getByText('소유자 계정')).toBeVisible();
  await shot(page, '진짜-11-사용자-관리');

  const memberEmail = `writer-${tag}@example.com`;
  const memberName = `작성자 ${tag.slice(-6)}`;
  await page.getByRole('button', { name: '사용자 발급' }).click();
  await expect(page.getByRole('heading', { name: '사용자 발급' })).toBeVisible();
  await page.getByLabel('구성원 이름').fill(memberName);
  await page.getByLabel('이메일').fill(memberEmail);
  // 주인 역할은 고를 수 없다 — 선택지에 나오지 않는다
  const role = page.getByLabel('권한 역할');
  await expect(role.getByRole('option', { name: '구성원', exact: true })).toBeAttached();
  await expect(role.getByRole('option', { name: /주인|소유자/ })).toHaveCount(0);
  await role.selectOption({ label: '구성원' });
  await page.getByLabel(/다른 길로 확인함/).check();
  await shot(page, '진짜-12-사용자-발급');
  // 서버가 아직 활성화 링크 메일을 내지 않아(로그에 없음) 연결 응답에서 코드를 읽는다 — 메일이 생기면 로그에서 읽게 바꾼다
  const linked = page.waitForResponse((response) =>
    /\/org\/accounts\/[^/]+\/link$/.test(new URL(response.url()).pathname),
  );
  await page.getByRole('button', { name: '발급', exact: true }).click();
  const body = (await (await linked).json()) as { activation_code: string };
  await expect(page.getByText('계정을 발급했습니다')).toBeVisible();
  await expect(table.getByText(memberName)).toBeVisible();
  // 활성화 코드는 화면에 보이지 않는다
  await expect(page.getByText(body.activation_code)).toHaveCount(0);
  await shot(page, '진짜-13-발급-뒤-목록');
  return { memberEmail, activationCode: body.activation_code };
}

test('소유자가 사용자 관리에서 구성원을 발급한다', async ({ page, context }) => {
  await addVirtualAuthenticator(context, page);
  const failures = collectFailures(page);
  await issueMember(page, String(Date.now()));

  // 이 줄에서 실패한 응답은 로그인 전의 내 계정 조회(401)뿐이어야 한다
  const unexpected = failures.filter((line) => !line.startsWith('401 GET /api/v1/me'));
  console.log(`실패한 API 응답(전부): ${JSON.stringify(failures, null, 1)}`);
  expect(unexpected).toEqual([]);
});

/** 받은 사람의 창에서 활성화 → 로그인 → 프로젝트 만들기 */
async function activateAndCreateProject(browser: Browser, issued: Issued, tag: string) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await addVirtualAuthenticator(context, page);
  await page.goto(`/activate#${issued.activationCode}`);
  await expect(page.getByRole('heading', { name: '첫 접속(활성화)' })).toBeVisible();
  await page.getByRole('button', { name: '다음' }).click();
  await page.getByRole('button', { name: '번호 받기' }).click();
  await expect(page.getByText('번호를 보냈습니다')).toBeVisible();
  await page.getByLabel('인증번호').fill(await codeFor(issued.memberEmail));
  await page.getByRole('button', { name: '번호 확인' }).click();
  await page.getByRole('button', { name: '패스키 등록' }).click();
  await page.getByRole('button', { name: '패스키로 로그인' }).click();
  await expect(page.getByRole('button', { name: '내 계정 메뉴' })).toBeVisible();

  await page.getByRole('button', { name: '프로젝트 만들기' }).click();
  await page.getByLabel('프로젝트 이름').fill(`시험 프로젝트 ${tag.slice(-6)}`);
  await page.getByRole('button', { name: '만들기', exact: true }).click();
  await expect(page).toHaveURL(/\/projects\/[^/]+\/requirements$/);
  await page.goto('/');
  await expect(page.getByRole('link', { name: `시험 프로젝트 ${tag.slice(-6)}` })).toBeVisible();
  await context.close();
}

test('받은 사람이 활성화해 로그인하고 프로젝트를 만든다', async ({ page, context, browser }) => {
  // 서버에 아직 없는 것 둘 때문에 여기서 끊긴다(2026-11-27 확인):
  //  - 활성화 코드 확인(POST /api/v1/auth/activation/check)이 없다 — 404라 화면이 「쓸 수 없습니다」를 보인다
  //  - 연결할 때 활성화 링크 메일을 내지 않는다(send_link_mail을 보내도 서버 로그에 메일이 없다)
  // 서버에 둘이 들어오면 이 표시를 떼고 돌린다.
  test.fixme(true, '서버에 활성화 코드 확인과 활성화 링크 메일이 아직 없다');
  const tag = String(Date.now());
  await addVirtualAuthenticator(context, page);
  await activateAndCreateProject(browser, await issueMember(page, tag), tag);
});
