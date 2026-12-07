import { expect, test, type Locator, type Page } from '@playwright/test';
import { addVirtualAuthenticator, codeFor, shot } from './helpers';

// 키보드만으로 — 가입의 마지막 단계(내 업무 계정 만들기)를 미루고, 사용자 관리의 안내로 돌아와 업무 계정을 만든다.
// 가입 앞 단계는 다른 흐름 시험이 덮으므로 여기서는 준비로만 지나간다. 키보드 구간에서는 마우스 · 터치 입력이
// 한 번도 없어야 한다 — 페이지가 받은 포인터 입력을 세어 시험이 스스로 확인한다.

/** Tab을 눌러 그 요소에 초점이 갈 때까지 간다(끝까지 못 가면 실패) */
async function tabTo(page: Page, target: Locator, limit = 40) {
  for (let n = 0; n < limit; n += 1) {
    await page.keyboard.press('Tab');
    if (await target.evaluate((el) => el === document.activeElement).catch(() => false)) return;
  }
  throw new Error(`Tab ${limit}번 안에 초점이 가지 않음`);
}

const HITS = 'e2e-pointer-hits';

/** 페이지가 받은 포인터 입력 수를 세기 시작한다 — 새 문서마다 다시 달고, 수는 창의 세션 저장소에 쌓는다 */
async function countPointer(page: Page) {
  await page.addInitScript((key) => {
    for (const kind of ['pointerdown', 'mousedown', 'touchstart'])
      window.addEventListener(
        kind,
        () => sessionStorage.setItem(key, String(Number(sessionStorage.getItem(key) ?? 0) + 1)),
        true,
      );
  }, HITS);
}

const pointerHits = (page: Page) =>
  page.evaluate((key) => Number(sessionStorage.getItem(key) ?? 0), HITS);

test('키보드만으로 내 업무 계정 만들기를 미뤘다가 사용자 관리에서 돌아와 만든다', async ({
  page,
  context,
}) => {
  await addVirtualAuthenticator(context, page);
  const stamp = Date.now();
  const email = `e2e-kb-${stamp}@example.com`;
  const tag = String(stamp).slice(-6);

  // 준비 — 가입 · 소유자 계정 패스키 · 복구 코드 · 로그인
  await page.goto('/signup');
  await page.getByLabel('이메일').fill(email);
  await page.getByRole('button', { name: '번호 받기' }).click();
  await expect(page.getByText('번호를 보냈습니다')).toBeVisible();
  await page.getByLabel('인증번호').fill(await codeFor(email));
  await page.getByRole('button', { name: '번호 확인' }).click();
  await expect(page.getByText('확인됨')).toBeVisible();
  await page.getByLabel('조직 이름').fill(`키보드 조직 ${tag}`);
  await page.getByLabel('내 표시 이름').fill(`키보드 ${tag}`);
  await page.getByLabel('이용약관에 동의합니다').check();
  await page.getByLabel('만 14세 이상입니다').check();
  await page.getByRole('button', { name: '가입', exact: true }).click();
  await page.getByRole('button', { name: '소유자 계정 패스키 등록' }).click();
  await page.getByLabel('복구 코드를 보관했습니다').check();
  await page.getByRole('button', { name: '다음' }).click();
  // 로그인 단계로 넘어간 것을 본 뒤에 다시 읽는다 — 넘어가기 전에 다시 읽으면 복구 코드 단계에 머문다
  await expect(page.getByRole('button', { name: '패스키로 로그인' })).toBeVisible();

  // 여기부터 키보드만 — 로그인 단추도 키보드로 누른다
  await countPointer(page);
  await page.reload();
  await expect(page.getByRole('heading', { name: '로그인' })).toBeVisible();
  await tabTo(page, page.getByRole('button', { name: '패스키로 로그인' }));
  await page.keyboard.press('Enter');

  // ⑤ 내 업무 계정 만들기 — 미룬다
  await expect(page.getByRole('heading', { name: '내 업무 계정 만들기' })).toBeVisible();
  await tabTo(page, page.getByRole('button', { name: '나중에 하기' }));
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/$/);

  // 사용자 관리의 안내로 돌아온다
  await page.goto('/org/users');
  const back = page.getByRole('link', { name: '내 업무 계정 만들기' });
  await expect(back).toBeVisible();
  await tabTo(page, back, 80);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: '내 업무 계정 만들기' })).toBeVisible();

  // 만든다 — 초점이 단추에 보이고, 만든 결과가 상태 글로 바뀐다
  const make = page.getByRole('button', { name: '내 업무 계정 만들기' });
  await tabTo(page, make);
  await expect(make).toBeFocused();
  await shot(page, '키보드-내-업무-계정-만들기-초점');
  await page.keyboard.press('Enter');
  await expect(page.getByText('만들어짐 · 패스키 없음')).toBeVisible();
  await expect(page.getByRole('button', { name: '업무 계정 패스키 등록' })).toBeVisible();
  await shot(page, '키보드-내-업무-계정-만들어짐');

  // 만든 뒤에는 사용자 관리의 안내가 사라진다(내 구성원에 이어진 업무 계정이 생김)
  await page.goto('/org/users');
  await expect(page.getByRole('heading', { name: '사용자 관리' })).toBeVisible();
  await expect(page.getByRole('link', { name: '내 업무 계정 만들기' })).toHaveCount(0);

  expect(await pointerHits(page)).toBe(0);
});
