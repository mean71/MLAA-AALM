import { expect, test } from '@playwright/test';
import {
  activateMember,
  addVirtualAuthenticator,
  collectFailures,
  issueMember,
  shot,
  signupOwnerAndLogin,
} from './helpers';

// 진짜 서버로 도는 셋째 줄 — (업무 계정) 프로젝트 만들기 → 요구 만들기 → 수용 기준 줄 → 고치기 · 버전 이력 → 승인.
// 프로젝트 만들기와 승인은 업무 계정으로만 된다. 프로젝트를 만들려면 조직 관리자 역할이 있어야 한다(구성원 역할로는 거부된다).
// **대신 답하는 것 하나**: 활성화 코드 확인(첫 접속 화면의 첫 조회)은 서버에 아직 없어 시험이 그 한 요청만 대신 답한다.
// 인증번호 · 패스키 등록 · 로그인 · 프로젝트 · 요구 · 승인은 모두 진짜 서버다.

const ROLE = process.env.MLAA_E2E_MEMBER_ROLE ?? '조직 관리자';

test('업무 계정으로 프로젝트와 요구를 만들고, 고치고, 승인한다', async ({
  page,
  context,
  browser,
}) => {
  const tag = String(Date.now());
  await addVirtualAuthenticator(context, page);
  await signupOwnerAndLogin(page, tag);
  const issued = await issueMember(page, tag, ROLE);

  const memberContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const member = await memberContext.newPage();
  await addVirtualAuthenticator(memberContext, member);
  const failures = collectFailures(member);
  await activateMember(member, issued, { standInForCheck: true });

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

  // 요구 만들기 — 목록 옆 패널
  await member.getByRole('button', { name: '요구 만들기' }).click();
  const panel = member.getByRole('complementary', { name: '요구 만들기' });
  await panel.getByLabel('이름').fill('초대로만 가입한다');
  await panel.getByLabel('기능 영역').selectOption({ label: '공통' });
  await shot(member, '진짜-22-요구-만들기-패널');
  await panel.getByRole('button', { name: '저장' }).click();

  // 상세 — 번호가 붙고 버전 1
  await expect(member.getByRole('heading', { name: /^REQ-\d+ 초대로만 가입한다$/ })).toBeVisible();
  await expect(member.getByText('버전 1', { exact: true })).toBeVisible();

  // 수용 기준 줄 더하기 → 버전 2
  await member.getByLabel('새 수용 기준 줄').fill('초대 코드 없이 가입하면 거부한다');
  await member.getByRole('button', { name: '줄 더하기' }).click();
  await expect(
    member.getByRole('table', { name: '수용 기준' }).getByText('초대 코드 없이 가입하면 거부한다'),
  ).toBeVisible();
  await expect(member.getByText('버전 2', { exact: true })).toBeVisible();

  // 고치기 → 버전 3, 옛 버전은 이력에 그대로
  await member.getByRole('button', { name: '편집' }).click();
  const editor = member.getByRole('complementary', { name: '요구 편집' });
  await editor.getByLabel('이름').fill('초대받은 사람만 가입한다');
  await editor.getByRole('button', { name: '저장' }).click();
  await expect(
    member.getByRole('heading', { name: /^REQ-\d+ 초대받은 사람만 가입한다$/ }),
  ).toBeVisible();
  await expect(member.getByText('버전 3', { exact: true })).toBeVisible();
  const versions = member.getByRole('table', { name: '버전 이력' });
  await expect(versions.getByRole('row')).toHaveCount(4);
  await shot(member, '진짜-23-요구-상세-버전-3');

  // 승인 — 패스키로 다시 확인
  await member.getByRole('button', { name: '승인', exact: true }).click();
  await expect(member.getByText(/버전 3이 승인본입니다/)).toBeVisible();
  await expect(versions.getByText('승인본')).toBeVisible();
  await expect(member.getByRole('button', { name: '편집' })).toHaveCount(0);
  await shot(member, '진짜-24-요구-승인-뒤');

  // 목록으로 돌아가면 그 요구가 한 줄로 보인다
  await member.getByRole('link', { name: '요구사항' }).first().click();
  const row = member.getByRole('row', { name: /초대받은 사람만 가입한다/ });
  await expect(row).toBeVisible();
  await shot(member, '진짜-25-요구-목록');
  console.log(`목록의 그 줄: ${(await row.innerText()).replace(/\s+/g, ' ')}`);
  console.log(`실패한 API 응답(전부): ${JSON.stringify(failures, null, 1)}`);
  await memberContext.close();
});
