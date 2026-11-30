import { expect, test } from '@playwright/test';
import {
  activateMember,
  addVirtualAuthenticator,
  collectFailures,
  grantOrgRole,
  issueMember,
  shot,
  signupOwnerAndLogin,
} from './helpers';

// 진짜 서버로 도는 셋째 줄 — 발급 → 역할 주기 → (받은 사람) 활성화 · 로그인 → 프로젝트 만들기 →
// 요구 만들기 → 수용 기준 줄 → 고치기 · 버전 이력 → 승인. 시험이 대신 답하는 요청은 없다.
// 프로젝트 만들기와 승인은 업무 계정으로만 되고, 프로젝트를 만들려면 조직 관리자 역할이 있어야 한다.

const ROLE = process.env.MLAA_E2E_MEMBER_ROLE ?? '조직 관리자';

test('업무 계정으로 프로젝트와 요구를 만들고, 고치고, 승인한다', async ({
  page,
  context,
  browser,
}) => {
  const tag = String(Date.now());
  await addVirtualAuthenticator(context, page);
  await signupOwnerAndLogin(page, tag);
  // 구성원 역할로 발급한 뒤, 사용자 상세에서 조직 관리자 역할을 더 준다
  const issued = await issueMember(page, tag, '구성원');
  await grantOrgRole(page, issued.memberName, ROLE);
  await shot(page, '진짜-14-역할-주기-뒤');

  const memberContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const member = await memberContext.newPage();
  await addVirtualAuthenticator(memberContext, member);
  const failures = collectFailures(member);
  await activateMember(member, issued, { standInForCheck: false });

  // 프로젝트 만들기 — 업무 계정에는 단추가 있다
  await expect(member.getByRole('heading', { name: '프로젝트' })).toBeVisible();
  await member.getByRole('button', { name: '프로젝트 만들기' }).click();
  await member.getByLabel('프로젝트 이름').fill(`시험 프로젝트 ${tag.slice(-6)}`);
  await shot(member, '진짜-16-프로젝트-만들기');
  await member.getByRole('button', { name: '만들기', exact: true }).click();

  // 만들면 그 프로젝트의 요구 목록(비어 있음)
  await expect(member).toHaveURL(/\/projects\/[^/]+\/requirements$/);
  await expect(member.getByText('아직 요구가 없습니다')).toBeVisible();
  await shot(member, '진짜-21-요구-목록-빈');

  // 기능 영역 만들기 — 빈 프로젝트에서도 요구 작성까지 이어진다
  await member.getByRole('button', { name: '기능 영역 추가' }).click();
  const areaPanel = member.getByRole('complementary', { name: '기능 영역 만들기' });
  await areaPanel.getByLabel('이름').fill('회원 관리');
  await shot(member, '기능-영역-만들기');
  await areaPanel.getByRole('button', { name: '저장' }).click();
  await expect(member.getByText('기능 영역을 저장했습니다')).toBeVisible();

  await member.getByRole('button', { name: '기능 영역 편집 — 회원 관리' }).click();
  const areaEdit = member.getByRole('complementary', { name: '기능 영역 편집' });
  await areaEdit.getByLabel(/^약칭/).fill('MB');
  await areaEdit.getByLabel(/^순서/).fill('1');
  await shot(member, '기능-영역-기존-편집');
  await areaEdit.getByRole('button', { name: '저장', exact: true }).click();
  await expect(areaEdit).toHaveCount(0);
  // 요구 만들기 — 방금 만든 기능 영역이 골라져 있다
  await member.getByRole('button', { name: '요구 만들기' }).click();
  const panel = member.getByRole('complementary', { name: '요구 만들기' });
  await panel.getByLabel('이름').fill('초대로만 가입한다');
  await expect(panel.getByLabel('기능 영역', { exact: true }).locator('option:checked')).toHaveText(
    '회원 관리',
  );
  await shot(member, '진짜-22-요구-만들기-패널');
  await panel.getByRole('button', { name: '저장' }).click();

  // 상세 — 번호가 붙고 버전 1
  await expect(member.getByRole('heading', { name: /^REQ-\d+ 초대로만 가입한다$/ })).toBeVisible();
  await expect(member.getByText('버전 1', { exact: true })).toBeVisible();

  // 수용 기준 줄 더하기 → 버전 2
  await member.getByRole('tab', { name: /^수용 기준(?: \d+)?$/, exact: true }).click();
  await member.getByLabel('새 수용 기준 줄').fill('초대 코드 없이 가입하면 거부한다');
  await member.getByRole('button', { name: '수용 기준 저장' }).click();
  await expect(
    member
      .getByRole('table', { name: /^수용 기준(?: \d+)?$/ })
      .getByText('초대 코드 없이 가입하면 거부한다'),
  ).toBeVisible();
  await expect(member.getByText('버전 2', { exact: true })).toBeVisible();

  // 고치기 → 버전 3, 옛 버전은 이력에 그대로
  await member.getByRole('button', { name: '편집', exact: true }).click();
  const editor = member.getByRole('complementary', { name: '요구 편집' });
  await editor.getByLabel('이름').fill('초대받은 사람만 가입한다');
  await editor.getByRole('button', { name: '저장' }).click();
  await expect(
    member.getByRole('heading', { name: /^REQ-\d+ 초대받은 사람만 가입한다$/ }),
  ).toBeVisible();
  await expect(member.getByText('버전 3', { exact: true })).toBeVisible();
  // 기록 감사는 이 요구만 조회한다 — 이력 탭의 「모두」가 처음 열릴 때 함께 읽는다
  const recordId = new URL(member.url()).pathname.split('/').at(-1)!;
  const auditResponse = member.waitForResponse((response) => {
    const url = new URL(response.url());
    return (
      url.pathname.endsWith('/audit-logs') &&
      url.searchParams.get('target_id') === recordId &&
      url.searchParams.get('target_kind') === '요구'
    );
  });
  await member.getByRole('tab', { name: '이력', exact: true }).click();
  await member.getByRole('tab', { name: /^버전/ }).click();
  const versions = member.getByRole('table', { name: '버전 이력' });
  await expect(versions.getByRole('row')).toHaveCount(4);
  await shot(member, '진짜-23-요구-상세-버전-3');

  // 승인 — 패스키로 다시 확인
  await member.getByRole('button', { name: '승인', exact: true }).click();
  await expect(member.getByText(/버전 3이 승인본입니다/)).toBeVisible();
  await expect(versions.getByRole('cell', { name: '승인본' })).toBeVisible();
  await expect(member.getByRole('button', { name: '편집', exact: true })).toHaveCount(0);
  await shot(member, '진짜-24-요구-승인-뒤');

  await member.getByRole('tab', { name: '감사', exact: true }).click();
  expect((await auditResponse).status()).toBe(200);
  await expect(member.getByRole('table', { name: '감사 기록 표' })).toBeVisible();
  await shot(member, '요구-감사');

  // 목록으로 돌아가면 그 요구가 한 줄로 보인다
  await member.getByRole('link', { name: '요구사항' }).first().click();
  const row = member.getByRole('row', { name: /초대받은 사람만 가입한다/ });
  await expect(row).toBeVisible();
  await shot(member, '진짜-25-요구-목록');
  await expect(member.getByLabel('검색어', { exact: true })).toBeEnabled();
  await expect(member.getByText(/기능 영역으로 거르기는 아직 사용할 수 없습니다/)).toBeVisible();
  await row.getByRole('button', { name: '초대받은 사람만 가입한다', exact: true }).click();
  const peek = member.getByRole('complementary', { name: '고른 요구' });
  await expect(peek.getByRole('button', { name: '자세히' })).toBeVisible();
  await shot(member, '요구-목록-옆상세');
  await member.setViewportSize({ width: 1024, height: 900 });
  await shot(member, '요구-목록-옆상세-1024');
  await member.setViewportSize({ width: 768, height: 900 });
  await shot(member, '요구-목록-옆상세-768');
  await member.setViewportSize({ width: 1440, height: 900 });
  await member.evaluate(() => document.documentElement.classList.add('dark'));
  await shot(member, '요구-목록-옆상세-어두움');
  console.log(`목록의 그 줄: ${(await row.innerText()).replace(/\s+/g, ' ')}`);
  console.log(`실패한 API 응답(전부): ${JSON.stringify(failures, null, 1)}`);
  await memberContext.close();
});
