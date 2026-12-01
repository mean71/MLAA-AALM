import { expect, test } from '@playwright/test';
import {
  addVirtualAuthenticator,
  collectFailures,
  issueMember,
  shot,
  signupOwnerAndLogin,
} from './helpers';

// 진짜 서버로 도는 사용자 관리 줄 — 발급한 구성원의 활성화 코드 다시 보내기 · 철회 → 구성원 정보 고치기 →
// 팀 만들기와 소속 넣기 → 계정 삭제. 가입은 한 번만 한다(서버의 가입 시도 제한).

test('소유자가 구성원 정보를 고치고 팀에 넣고 활성화 코드를 다시 보내고 계정을 삭제한다', async ({
  page,
  context,
}) => {
  const tag = String(Date.now());
  await addVirtualAuthenticator(context, page);
  const failures = collectFailures(page);
  await signupOwnerAndLogin(page, tag);
  const issued = await issueMember(page, tag, '조직 구성원');

  await test.step('활성화 코드 — 이 계정에 낸 코드가 보이고, 다시 보내면 옛 코드는 철회된다', async () => {
    const codes = page.getByRole('table', { name: '활성화 코드 표' });
    await expect(codes.getByText('대기')).toHaveCount(1);
    const resent = page.waitForResponse(
      (response) =>
        /\/api\/v1\/org\/activation-codes\/[^/]+\/resend$/.test(new URL(response.url()).pathname) &&
        response.request().method() === 'POST',
    );
    await page.getByRole('button', { name: '다시 보내기' }).click();
    expect((await resent).status()).toBe(200);
    await expect(page.getByText(/활성화 코드를 다시 보냈습니다/)).toBeVisible();
    await expect(codes.getByText('철회됨')).toHaveCount(1);
    await expect(codes.getByText('대기')).toHaveCount(1);
    // 새 코드 값은 화면에 두지 않는다 — 메일로만 간다
    const body = (await (await resent).json()) as { activation_code: string };
    await expect(page.getByText(body.activation_code)).toHaveCount(0);
    await shot(page, '진짜-21-활성화-코드');

    await codes.getByRole('button', { name: '철회' }).click();
    await codes.getByRole('group').getByRole('button', { name: '철회' }).click();
    await expect(page.getByText('활성화 코드를 철회했습니다')).toBeVisible();
    await expect(codes.getByText('철회됨')).toHaveCount(2);
  });

  const renamed = `고친 이름 ${tag.slice(-6)}`;
  await test.step('구성원 정보 — 같은 자리에서 이름 · 휴대폰을 고친다', async () => {
    await page.getByRole('tab', { name: '사용자 정보' }).click();
    const member = page.getByRole('region', { name: '구성원' });
    await member.getByRole('button', { name: '편집' }).click();
    await member.getByLabel('이름').fill(renamed);
    await member.getByLabel(/휴대폰 번호/).fill('01012345678');
    await member.getByRole('button', { name: '저장' }).click();
    await expect(member.getByText('저장했습니다')).toBeVisible();
    await expect(page.getByRole('heading', { name: renamed })).toBeVisible();
    await expect(member.getByText('010****5678')).toBeVisible();
    await shot(page, '진짜-22-구성원-고침');
  });

  const teamName = `시험 팀 ${tag.slice(-6)}`;
  await test.step('팀 — 사용자 관리의 팀 보기에서 만든다', async () => {
    await page
      .getByRole('navigation', { name: '왼쪽 메뉴' })
      .getByRole('link', { name: '사용자 관리' })
      .click();
    await page.getByRole('tab', { name: '팀' }).click();
    await page.getByRole('button', { name: '팀 더하기' }).click();
    const card = page.getByRole('region', { name: '팀 더하기' });
    await card.getByLabel('팀 이름').fill(teamName);
    await card.getByRole('button', { name: '저장' }).click();
    await expect(page.getByText('저장했습니다')).toBeVisible();
    await expect(page.getByRole('table', { name: '팀 표' }).getByText(teamName)).toBeVisible();
    await shot(page, '진짜-23-팀');
  });

  await test.step('팀 소속 — 사용자 정보에서 그 팀에 넣는다', async () => {
    await page.getByRole('tab', { name: '계정' }).click();
    await page.getByRole('table', { name: '계정 표' }).getByRole('link', { name: renamed }).click();
    await expect(page.getByRole('heading', { name: renamed })).toBeVisible();
    const teams = page.getByRole('region', { name: '팀 소속' });
    await teams.getByLabel('넣을 팀').selectOption({ label: teamName });
    await teams.getByRole('button', { name: '팀에 넣기' }).click();
    await expect(teams.getByText('팀에 넣었습니다')).toBeVisible();
    await expect(
      teams.getByRole('table', { name: '팀 소속 표' }).getByText(teamName),
    ).toBeVisible();
  });

  await test.step('계정 삭제 — 한 번 묻고 지운 뒤 사용자 관리로 돌아간다', async () => {
    await page.getByRole('button', { name: '계정 삭제' }).click();
    const ask = page.getByRole('group', { name: '계정 삭제' });
    await expect(ask.getByText(/되돌릴 수 없음/)).toBeVisible();
    await ask.getByRole('button', { name: '계정 삭제' }).click();
    await expect(page.getByText('계정을 삭제했습니다')).toBeVisible();
    await expect(page).toHaveURL(/\/org\/users$/);
    await shot(page, '진짜-24-계정-삭제');
  });

  expect(issued.memberEmail).toContain('@');
  // 실패한 응답은 로그인 전의 내 계정 조회(401)와 아직 게시하지 않은 운영 고지(404)뿐이어야 한다
  expect(
    failures.filter(
      (line) =>
        !line.startsWith('401 GET /api/v1/me') &&
        !/^404 GET \/api\/v1\/public\/legal-documents /.test(line),
    ),
  ).toEqual([]);
});
