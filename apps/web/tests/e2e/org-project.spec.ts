import { expect, test } from '@playwright/test';
import {
  activateMember,
  addVirtualAuthenticator,
  collectFailures,
  issueMember,
  shot,
  signupOwnerAndLogin,
} from './helpers';

// 진짜 서버로 도는 둘째 줄 — 가입한 소유자 → 사용자 관리 → 구성원 발급 → (받은 사람) 활성화 · 로그인.
// 소유자와 받은 사람은 창(브라우저 맥락)이 다르다: 패스키도 세션도 따로다.

test('소유자가 사용자 관리에서 구성원을 발급한다', async ({ page, context }) => {
  const tag = String(Date.now());
  await addVirtualAuthenticator(context, page);
  const failures = collectFailures(page);
  await signupOwnerAndLogin(page, tag);
  await page.getByRole('link', { name: '사용자 관리' }).click();
  await expect(page.getByRole('table', { name: '계정 표' }).getByText('소유자 계정')).toBeVisible();
  await shot(page, '진짜-11-사용자-관리');

  // 주인 역할은 고를 수 없다 — 선택지에 나오지 않는다
  await page.getByRole('button', { name: '사용자 발급' }).click();
  await expect(
    page.getByLabel('권한 역할').getByRole('option', { name: /주인|소유자/ }),
  ).toHaveCount(0);
  await shot(page, '진짜-12-사용자-발급');
  await page.getByRole('button', { name: '취소' }).click();

  const issued = await issueMember(page, tag, '구성원');
  // 활성화 코드는 화면에 보이지 않는다
  await expect(page.getByText(issued.activationCode)).toHaveCount(0);
  await shot(page, '진짜-13-발급-뒤-목록');

  // 이 줄에서 실패한 응답은 로그인 전의 내 계정 조회(401)뿐이어야 한다
  expect(failures.filter((line) => !line.startsWith('401 GET /api/v1/me'))).toEqual([]);
});

test('받은 사람이 메일의 링크로 활성화해 로그인한다 — 대신 답하는 것 없이', async ({
  page,
  context,
  browser,
}) => {
  // 서버에 아직 없는 것 둘 때문에 끊긴다(2026-11-27 확인):
  //  - 활성화 코드 확인(POST /api/v1/auth/activation/check)이 없다 — 404라 화면이 「쓸 수 없습니다」를 보인다
  //  - 연결할 때 활성화 링크 메일을 내지 않는다(send_link_mail을 보내도 서버 로그에 메일이 없다)
  // 서버에 둘이 들어오면 이 표시를 떼고 돌린다(메일은 서버 로그에서 읽게 도우미도 바꾼다).
  test.fixme(true, '서버에 활성화 코드 확인과 활성화 링크 메일이 아직 없다');
  const tag = String(Date.now());
  await addVirtualAuthenticator(context, page);
  await signupOwnerAndLogin(page, tag);
  const issued = await issueMember(page, tag, '구성원');
  const memberContext = await browser.newContext();
  const memberPage = await memberContext.newPage();
  await addVirtualAuthenticator(memberContext, memberPage);
  await activateMember(memberPage, issued, { standInForCheck: false });
  await memberContext.close();
});
