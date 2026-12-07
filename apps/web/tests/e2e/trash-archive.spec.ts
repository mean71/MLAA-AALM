import { expect, test } from '@playwright/test';
import {
  activateMember,
  addVirtualAuthenticator,
  collectFailures,
  issueMember,
  shot,
  signupOwnerAndLogin,
} from './helpers';

// 진짜 서버로 도는 줄 — 요구를 지우면 휴지통에 가고 복원된다. 프로젝트를 보관하면 편집 단추가 사라지고
// 서버도 쓰기를 거부한다(같은 주소로 직접 보내도). 보관을 풀면 다시 쓴다. 시험이 대신 답하는 요청은 없다.

const ROLE = process.env.MLAA_E2E_MEMBER_ROLE ?? '조직 관리자';

test('요구를 휴지통에 보내고 복원하고, 프로젝트를 보관하면 읽기만 된다', async ({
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
  await activateMember(member, issued, { standInForCheck: false });

  // 프로젝트 · 기능 영역 · 요구 둘
  await member.getByRole('button', { name: '프로젝트 만들기' }).click();
  await member.getByLabel('프로젝트 이름').fill(`휴지통 프로젝트 ${tag.slice(-6)}`);
  await member.getByRole('button', { name: '만들기', exact: true }).click();
  await expect(member).toHaveURL(/\/projects\/[^/]+\/requirements$/);
  const projectId = new URL(member.url()).pathname.split('/')[2]!;
  await member.getByRole('button', { name: '기능 영역 추가' }).click();
  const areaPanel = member.getByRole('complementary', { name: '기능 영역 만들기' });
  await areaPanel.getByLabel('이름').fill('회원 관리');
  await areaPanel.getByRole('button', { name: '저장' }).click();
  await expect(member.getByText('기능 영역을 저장했습니다')).toBeVisible();
  for (const title of ['지울 요구', '남길 요구']) {
    await member.goto(`/projects/${projectId}/requirements`);
    await member.getByRole('button', { name: '요구 만들기', exact: true }).click();
    const panel = member.getByRole('complementary', { name: '요구 만들기' });
    await panel.getByLabel('이름').fill(title);
    // 주소를 새로 열면 방금 만든 영역이 저절로 골라지지 않을 수 있다 — 직접 고른다
    await panel.getByLabel('기능 영역', { exact: true }).selectOption({ label: '회원 관리' });
    await panel.getByRole('button', { name: '저장' }).click();
    await expect(
      member.getByRole('heading', { name: new RegExp(`^REQ-\\d+ ${title}$`) }),
    ).toBeVisible();
  }

  // 목록에서 골라 [삭제] — 확인은 그 자리에서 한 번, 가리키는 기록 수를 함께 본다
  await member.goto(`/projects/${projectId}/requirements`);
  const table = member.getByRole('table', { name: '요구 표' });
  await expect(table.getByText('지울 요구')).toBeVisible();
  await table
    .getByRole('checkbox', { name: /^고르기 — REQ-\d+$/ })
    .first()
    .check();
  await member.getByRole('button', { name: '고른 1건 삭제' }).click();
  await expect(member.getByText(/휴지통으로 옮깁니다/)).toBeVisible();
  await expect(member.getByText('이 기록을 가리키는 기록은 없습니다')).toBeVisible();
  await shot(member, '휴지통-삭제-확인');
  await member.getByRole('button', { name: '휴지통으로 옮기기' }).click();
  await expect(member.getByText('휴지통으로 옮겼습니다')).toBeVisible();
  // 머리 줄 · 묶음 머리(회원 관리) · 남은 요구 한 줄
  await expect(table.getByRole('row')).toHaveCount(3);
  await expect(table.getByText('지울 요구')).toHaveCount(0);

  // 휴지통을 켜면 옮긴 요구가 옮긴 때 · 옮긴 사람과 함께 보이고 [복원]으로 돌아온다
  await member.getByRole('switch', { name: '휴지통' }).click();
  const trash = member.getByRole('table', { name: '휴지통의 요구' });
  await expect(trash.getByText('지울 요구')).toBeVisible();
  await shot(member, '휴지통-목록');
  await trash.getByRole('button', { name: /^복원 — REQ-\d+$/ }).click();
  await expect(member.getByText('복원했습니다')).toBeVisible();
  await expect(member.getByText('휴지통이 비었습니다 — 삭제한 기록은 여기 머뭅니다')).toBeVisible();
  await member.getByRole('switch', { name: '휴지통' }).click();
  await expect(table.getByText('지울 요구')).toBeVisible();

  // 요구가 가리키는 기능 영역은 휴지통에 넣지 못한다 — 까닭과 가리키는 요구, 그 요구로 가는 길
  await member.getByRole('button', { name: '기능 영역 편집 — 회원 관리' }).click();
  const areaEdit = member.getByRole('complementary', { name: '기능 영역 편집' });
  await areaEdit.getByRole('button', { name: '삭제', exact: true }).click();
  await expect(areaEdit.getByText(/가리키는 요구 2건이 있어 휴지통에 넣지 못합니다/)).toBeVisible();
  await expect(areaEdit.getByRole('link', { name: /^REQ-\d+ 지울 요구$/ })).toBeVisible();
  await expect(areaEdit.getByRole('button', { name: '휴지통으로 옮기기' })).toHaveCount(0);
  await shot(member, '휴지통-영역-막힘');
  await areaEdit.getByRole('button', { name: '닫기', exact: true }).first().click();

  // 프로젝트 설정 › 보관 — 그 자리에서 한 번 확인
  await member.getByRole('link', { name: '프로젝트 설정', exact: true }).click();
  await expect(member.getByRole('heading', { name: '프로젝트 설정' })).toBeVisible();
  await shot(member, '프로젝트-설정');
  await member.getByRole('button', { name: '프로젝트 보관' }).click();
  await expect(
    member.getByText('이 프로젝트를 보관합니다. 모두 읽기만 할 수 있게 됩니다'),
  ).toBeVisible();
  await member.getByRole('button', { name: '보관하기' }).click();
  await expect(member.getByText('보관했습니다')).toBeVisible();
  await expect(member.getByRole('note').getByText(/보관한 프로젝트입니다/)).toBeVisible();
  await shot(member, '프로젝트-보관됨');

  // 요구사항 — 편집 단추가 사라지고 까닭이 보인다
  await member.getByRole('link', { name: '요구사항' }).first().click();
  await expect(member.getByText(/보관한 프로젝트라 읽기만 됩니다/)).toBeVisible();
  await expect(member.getByRole('button', { name: '요구 만들기', exact: true })).toHaveAttribute(
    'aria-disabled',
    'true',
  );
  await expect(table.getByRole('checkbox')).toHaveCount(0);
  await expect(table.getByRole('button', { name: /^이름 편집/ })).toHaveCount(0);
  await shot(member, '보관된-요구-목록');

  // 서버도 거부한다 — 화면을 거치지 않고 같은 쓰기를 보내도 422
  const xsrf = (await memberContext.cookies()).find((c) => c.name === 'XSRF-TOKEN')?.value ?? '';
  const denied = await member.request.post(`/api/v1/projects/${projectId}/records`, {
    headers: { 'Idempotency-Key': crypto.randomUUID(), 'X-XSRF-TOKEN': xsrf },
    data: { kind: '요구', title: '보관 뒤 요구', field_values: {} },
  });
  expect(denied.status()).toBe(422);
  expect((await denied.json()).detail).toContain('보관한 프로젝트');

  // 보관 풀기 — 다시 편집할 수 있다
  await member.getByRole('link', { name: '프로젝트 설정', exact: true }).click();
  await member.getByRole('button', { name: '복원' }).click();
  await expect(member.getByText('복원했습니다')).toBeVisible();
  await member.getByRole('link', { name: '요구사항' }).first().click();
  await expect(
    member.getByRole('button', { name: '요구 만들기', exact: true }),
  ).not.toHaveAttribute('aria-disabled', 'true');
  // 휴대폰 폭에서도 같은 화면을 본다
  await member.setViewportSize({ width: 390, height: 844 });
  await shot(member, '휴대폰-요구-목록');
  await member.goto(`/projects/${projectId}/settings`);
  await expect(member.getByRole('button', { name: '프로젝트 보관' })).toBeVisible();
  await shot(member, '휴대폰-프로젝트-설정');
  // 활성화 전의 로그인 확인(401) 같은 것은 빼고, 기록 · 프로젝트 호출은 하나도 실패하지 않았다
  expect(failures.filter((line) => /\/api\/v1\/(projects|records)/.test(line))).toEqual([]);
  await memberContext.close();
});
