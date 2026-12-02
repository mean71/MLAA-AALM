import { expect, test } from '@playwright/test';
import {
  activateMember,
  addVirtualAuthenticator,
  collectFailures,
  issueMember,
  grantOrgRole,
  saveRoleWithPasskey,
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

  // 역할은 여러 개 켠다 — 조직 구성원은 늘 붙고, 주인 역할과 승인자는 켤 수 없다
  await page.getByRole('button', { name: '사용자 발급' }).click();
  const issueDialog = page.getByRole('complementary', { name: '사용자 발급' });
  await expect(issueDialog.getByRole('checkbox', { name: /조직 구성원/ })).toBeDisabled();
  await expect(issueDialog.getByRole('checkbox', { name: /주인|소유자/ })).toHaveCount(0);
  await expect(issueDialog.getByRole('checkbox', { name: '프로젝트 등록' })).toHaveCount(0);
  await shot(page, '진짜-12-사용자-발급');
  await page.getByRole('button', { name: '취소' }).click();

  const issued = await issueMember(page, tag, '조직 구성원');
  // 발급하면 새 계정의 활성화 탭 — 연결 상태가 보이고 활성화 코드는 보이지 않는다
  await expect(page.getByText(issued.memberName + ' 연결됨')).toBeVisible();
  await expect(page.getByText(issued.activationCode)).toHaveCount(0);
  await shot(page, '진짜-13-발급-뒤-목록');

  await test.step('역할 주기 · 회수는 매번 패스키로 다시 확인한다', async () => {
    const granted = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === '/api/v1/org/role-grants' &&
        response.request().method() === 'POST',
    );
    await grantOrgRole(page, issued.memberName, '조직 관리자');
    const replacementId = (await (await granted).json()).id;
    const table = page.getByRole('table', { name: '역할 할당 표' });
    // 조직 역할은 켬 · 끔뿐 — 바꾸기 단추가 없다
    await expect(table.getByRole('button', { name: '조직 관리자 편집' })).toHaveCount(0);
    await page
      .locator('[id="role-grant-' + replacementId + '"]')
      .getByRole('button', { name: '조직 관리자 회수' })
      .click();
    const row = table.getByRole('row').filter({
      has: page.getByText('회수할까요? 다음 판정부터 효력이 없습니다', { exact: true }),
    });
    await saveRoleWithPasskey(
      page,
      row,
      '/api/v1/org/role-grants/' + replacementId + '/revoke',
      '회수',
    );
    await expect(page.getByText('역할을 회수했습니다')).toBeVisible();
  });
  // 실패한 응답은 로그인 전의 내 계정 조회(401)와 아직 게시하지 않은 운영 고지(404)뿐이어야 한다
  expect(
    failures.filter(
      (line) =>
        !line.startsWith('401 GET /api/v1/me') &&
        !/^404 GET \/api\/v1\/public\/legal-documents /.test(line),
    ),
  ).toEqual([]);
});

test('받은 사람이 메일의 링크로 활성화해 로그인한다 — 대신 답하는 것 없이', async ({
  page,
  context,
  browser,
}) => {
  const tag = String(Date.now());
  await addVirtualAuthenticator(context, page);
  await signupOwnerAndLogin(page, tag);
  const issued = await issueMember(page, tag, '조직 구성원');
  const memberContext = await browser.newContext();
  const memberPage = await memberContext.newPage();
  await addVirtualAuthenticator(memberContext, memberPage);
  await activateMember(memberPage, issued, { standInForCheck: false });
  await expect(memberPage.getByRole('button', { name: '내 계정 메뉴' })).toContainText(
    issued.memberName,
  );
  // 조직 구성원 역할만 가진 계정 — 계정 · 팀 · 감사 목록은 서버가 거부하므로 메뉴에 그 화면이 없다
  const menu = memberPage.getByRole('navigation', { name: '왼쪽 메뉴' });
  await expect(menu.getByRole('link', { name: '프로젝트', exact: true })).toBeVisible();
  await expect(menu.getByRole('link', { name: '사용자 관리' })).toHaveCount(0);
  await expect(menu.getByRole('link', { name: '감사 로그' })).toHaveCount(0);
  await shot(memberPage, '조직-구성원-메뉴');
  await memberContext.close();
});

test('소유자 계정이 프로젝트를 만들어 그 안에서 일하고, 그 프로젝트의 역할을 붙여 발급한다', async ({
  page,
  context,
}) => {
  const tag = String(Date.now());
  await addVirtualAuthenticator(context, page);
  const failures = collectFailures(page);
  await signupOwnerAndLogin(page, tag);
  // 소유자 계정은 조직의 루트 — 프로젝트를 만들고 그 프로젝트로 들어가 일한다
  await page
    .getByRole('navigation', { name: '왼쪽 메뉴' })
    .getByRole('link', { name: '프로젝트', exact: true })
    .click();
  await page.getByRole('button', { name: '프로젝트 만들기' }).click();
  const projectName = `소유자 프로젝트 ${tag.slice(-6)}`;
  await page.getByLabel('프로젝트 이름').fill(projectName);
  await page.getByRole('button', { name: '만들기', exact: true }).click();
  await expect(page).toHaveURL(/\/projects\/[^/]+\/requirements$/);
  await expect(page.getByRole('button', { name: '기능 영역 추가' })).toBeVisible();
  await shot(page, '소유자-프로젝트-만든-뒤');
  // 그 프로젝트의 편집자 역할을 켜서 발급한다(프로젝트 역할은 프로젝트 범위로만)
  const issued = await issueMember(page, tag, '편집자', projectName);
  await expect(page.getByRole('heading', { name: issued.memberName })).toBeVisible();
  expect(
    failures.filter(
      (line) =>
        !line.startsWith('401 GET /api/v1/me') &&
        !/^404 GET \/api\/v1\/public\/legal-documents /.test(line),
    ),
  ).toEqual([]);
});
