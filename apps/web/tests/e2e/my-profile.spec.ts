import { expect, test } from '@playwright/test';
import { addVirtualAuthenticator, collectFailures, shot, signupOwnerAndLogin } from './helpers';

// 내 계정 › 프로필 — 로그인한 사람이 프로필 면에서 표시 이름을 고친다(본 구성원 버전을 함께 보냄).
// 비우고 저장하면 보내지 않고 이유를 보이고, 취소하면 그대로이며, 저장하면 오른쪽 위 이름과 머리 줄까지 바뀐다.

test('로그인한 사람이 프로필 면에서 표시 이름을 고친다', async ({ page, context }) => {
  await addVirtualAuthenticator(context, page);
  const owner = await signupOwnerAndLogin(page, `prof-${Date.now()}`);
  // 로그인 전의 「로그인이 필요합니다」는 세지 않는다 — 로그인한 뒤부터 실패한 응답을 모은다
  const failed = collectFailures(page);

  await page.getByRole('button', { name: '내 계정 메뉴' }).click();
  await page.getByRole('link', { name: '내 계정' }).click();
  await expect(page).toHaveURL(/\/me$/);
  await expect(page.getByRole('link', { name: '프로필' })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByText(owner.email)).toBeVisible();
  await shot(page, '프로필-읽기');

  // 비운 채 저장 — 보내지 않고 이유를 보인다. 취소하면 원래 이름이 남는다
  await page.getByRole('button', { name: '이름 고치기' }).click();
  await page.getByRole('textbox', { name: '표시 이름' }).fill('   ');
  await page.getByRole('button', { name: '저장' }).click();
  await expect(page.getByText('표시 이름을 적어 주세요')).toBeVisible();
  await page.getByRole('button', { name: '취소' }).click();
  await expect(page.getByRole('textbox', { name: '표시 이름' })).toHaveCount(0);
  await expect(page.getByText(owner.name).first()).toBeVisible();

  // 저장 — 고친 이름이 면과 머리 줄에 바로 보이고, 새로 읽어도 그대로다
  const renamed = `${owner.name} 고침`;
  await page.getByRole('button', { name: '이름 고치기' }).click();
  await page.getByRole('textbox', { name: '표시 이름' }).fill(` ${renamed} `);
  await shot(page, '프로필-고치는-중');
  await page.getByRole('button', { name: '저장' }).click();
  await expect(page.getByText('표시 이름을 고쳤습니다')).toBeVisible();
  await expect(page.getByRole('main').getByText(renamed).first()).toBeVisible();
  await page.reload();
  await expect(page.getByRole('main').getByText(renamed).first()).toBeVisible();
  await shot(page, '프로필-고침');

  expect(failed).toEqual([]);
});
