import { expect, test } from '@playwright/test';

// 로컬 전용 보낸 메일 보기 — 가입 화면의 링크로 새 탭을 열고, 번호 받기를 누르면 그 메일이 뜬다.
// 서버를 bootTestRun(시험 소스의 로컬 실행)으로 띄워 둔 채 돈다. 가입 횟수 한도를 한 번 쓴다.

test('가입 화면에서 보낸 메일 보기로 인증번호를 본다', async ({ page, context }) => {
  const stamp = Date.now();
  const email = `dev-mail-${stamp}@example.com`;

  await page.goto('/signup');
  const link = page.getByRole('link', { name: '보낸 메일 보기' });
  await expect(link).toBeVisible();

  const [mails] = await Promise.all([context.waitForEvent('page'), link.click()]);
  await mails.waitForLoadState();
  await expect(mails.getByRole('note')).toContainText('로컬 전용');
  await mails.getByLabel('받는 주소로 거르기').fill(email);

  await page.getByLabel('이메일').fill(email);
  await page.getByRole('button', { name: '번호 받기' }).click();
  await expect(page.getByText('번호를 보냈습니다')).toBeVisible();

  // 3초마다 다시 읽는다 — 기다리지 않고 [새로 고침]을 눌러도 된다
  await mails.getByRole('button', { name: '새로 고침' }).click();
  await expect(mails.getByText(email)).toBeVisible();
  await expect(mails.getByRole('button', { name: /^\d{6} 복사$/ })).toBeVisible();
});

test('로그인 화면에는 보낸 메일 링크가 없다', async ({ page }) => {
  await page.goto('/login');
  await expect(page.getByRole('heading', { name: '로그인' })).toBeVisible();
  await expect(page.getByRole('link', { name: '보낸 메일 보기' })).toHaveCount(0);
});
