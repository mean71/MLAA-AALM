import { expect, type Browser, type Locator, type Page } from '@playwright/test';
import { addVirtualAuthenticator, shot, signupOwnerAndLogin } from './helpers';

// 문제 보고 흐름 — 서비스 관리자의 창(패스키를 가진 창)에서 이어 돈다.
// 소유자가 다른 창에서 계정 메뉴의 [문제 보고]로 보고를 보내고(한 건은 마우스로, 한 건은 키보드만으로) →
// 서비스 관리자가 [문제 보고 처리]에서 그 줄을 펼쳐 보낸 글을 보고 처리 상태를 「확인 중」으로 바꾼다 → 탭의 건수가 바뀐다.
// 두 화면 모두 조작에 이름이 있는지(접근성 트리) 본다. 하루 한도 · 비밀값 거부는 서버 통합 시험과 화면 단위 시험이 본다.

const CONTROLS =
  'button|link|textbox|checkbox|radio|combobox|tab|switch|spinbutton|searchbox|menuitem|img';
const UNNAMED = new RegExp(`^\\s*- (${CONTROLS})(\\s*\\[[^\\]]*\\])*\\s*(:.*)?$`);

/** 이름 없이 나온 조작 줄 — 접근성 트리의 「- button」처럼 따옴표 이름이 없는 줄 */
async function unnamedControls(scope: Locator): Promise<string[]> {
  const tree = await scope.ariaSnapshot();
  return tree.split('\n').filter((line) => UNNAMED.test(line));
}

/** Tab을 눌러 그 요소에 초점이 갈 때까지 간다(끝까지 못 가면 실패) */
async function tabTo(page: Page, target: Locator, limit = 60) {
  for (let n = 0; n < limit; n += 1) {
    if (await target.evaluate((el) => el === document.activeElement).catch(() => false)) return;
    await page.keyboard.press('Tab');
  }
  await expect(target).toBeFocused();
}

const HITS = 'e2e-report-pointer-hits';

/** 탭 이름 끝의 건수 */
async function tabCount(page: Page, label: string): Promise<number> {
  const tab = page.getByRole('tab', { name: new RegExp(`^${label} \\d+$`) });
  await expect(tab).toBeVisible();
  return Number(/(\d+)$/.exec((await tab.getAttribute('aria-label')) ?? '')?.[1]);
}

export async function problemReportFlow(page: Page, browser: Browser) {
  const tag = String(Date.now());
  const title = `흐름 시험 보고 ${tag.slice(-6)}`;
  const keyboardTitle = `키보드 보고 ${tag.slice(-6)}`;

  // 보내는 사람 — 따로 된 창에서 가입한 소유자
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const owner = await context.newPage();
  await addVirtualAuthenticator(context, owner);
  const who = await signupOwnerAndLogin(owner, `report-${tag}`);

  // 계정 메뉴 › 문제 보고 — 대화 상자가 열리고 초점은 제목 칸
  const menu = owner.getByRole('button', { name: '내 계정 메뉴' });
  await menu.click();
  await owner.getByRole('button', { name: '문제 보고', exact: true }).click();
  const dialog = owner.getByRole('dialog', { name: '문제 보고' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel('제목')).toBeFocused();
  expect(await unnamedControls(dialog), '문제 보고 대화 상자').toEqual([]);
  await shot(owner, '문제보고-01-양식');

  // 빈 칸이면 전송본으로 넘어가지 않는다
  await dialog.getByRole('button', { name: '전송본 보기' }).click();
  await expect(dialog.getByText('제목을 적어 주세요')).toBeVisible();
  await expect(dialog.getByLabel('제목')).toBeFocused();

  await dialog.getByLabel('제목').fill(title);
  await dialog.getByLabel('내용').fill('요구를 저장하면 멈춥니다\n두 번 눌러도 같습니다');
  await dialog.getByRole('button', { name: '전송본 보기' }).click();
  const final = dialog.getByRole('region', { name: '최종 전송본' });
  await expect(final).toContainText('요구를 저장하면 멈춥니다');
  await expect(final).toContainText('보던 화면: /');
  await expect(dialog.getByLabel('제목')).toHaveAttribute('readonly', '');
  await shot(owner, '문제보고-02-전송본');
  await dialog.getByRole('button', { name: '보내기' }).click();
  await expect(dialog).toBeHidden();
  await expect(owner.getByRole('status').filter({ hasText: '보냈습니다' })).toBeVisible();
  // 닫으면 초점이 연 단추(계정 메뉴)로 돌아온다
  await expect(menu).toBeFocused();
  await shot(owner, '문제보고-03-보냄');

  // 키보드만으로 한 건 더 — 종류는 개선 의견. 이 구간에서 페이지가 받은 포인터 입력은 0이어야 한다
  await owner.evaluate((key) => {
    sessionStorage.setItem(key, '0');
    for (const kind of ['pointerdown', 'mousedown', 'touchstart'])
      window.addEventListener(
        kind,
        () => sessionStorage.setItem(key, String(Number(sessionStorage.getItem(key) ?? 0) + 1)),
        true,
      );
  }, HITS);
  await owner.keyboard.press('Enter');
  await tabTo(owner, owner.getByRole('button', { name: '문제 보고', exact: true }));
  await owner.keyboard.press('Enter');
  await expect(dialog.getByLabel('제목')).toBeFocused();
  await owner.keyboard.type(keyboardTitle);
  await owner.keyboard.press('Tab');
  await owner.keyboard.type('목록에서 이름으로 찾을 수 있으면 좋겠습니다');
  // 종류 — 라디오 묶음은 화살표로 고른다
  await owner.keyboard.press('Shift+Tab');
  await owner.keyboard.press('Shift+Tab');
  await expect(dialog.getByRole('radio', { name: '문제 보고' })).toBeFocused();
  await owner.keyboard.press('ArrowRight');
  await expect(dialog.getByRole('radio', { name: '개선 의견' })).toBeChecked();
  await tabTo(owner, dialog.getByRole('button', { name: '전송본 보기' }));
  await owner.keyboard.press('Enter');
  await expect(dialog.getByRole('region', { name: '최종 전송본' })).toContainText('개선 의견');
  // 초점은 창 안에서 돈다 — 보내기 단추까지 Tab으로
  await tabTo(owner, dialog.getByRole('button', { name: '보내기' }));
  await owner.keyboard.press('Enter');
  await expect(dialog).toBeHidden();
  await expect(owner.getByRole('status').filter({ hasText: '보냈습니다' })).toBeVisible();
  expect(await owner.evaluate((key) => Number(sessionStorage.getItem(key) ?? 0), HITS)).toBe(0);

  // Esc — 적은 값이 있으면 한 번 묻고, 버리면 닫힌다
  await menu.click();
  await owner.getByRole('button', { name: '문제 보고', exact: true }).click();
  await dialog.getByLabel('제목').fill('버릴 글');
  await owner.keyboard.press('Escape');
  await expect(dialog.getByRole('group', { name: '적은 것을 버릴까요?' })).toBeVisible();
  await dialog.getByRole('button', { name: '버리기' }).click();
  await expect(dialog).toBeHidden();
  await context.close();

  // 서비스 관리자 — 왼쪽 메뉴의 문제 보고 처리
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/ops');
  await page
    .getByRole('navigation', { name: '왼쪽 메뉴' })
    .getByRole('link', { name: '문제 보고 처리', exact: true })
    .click();
  await expect(page).toHaveURL(/\/ops\/reports$/);
  await expect(page.getByRole('heading', { name: '문제 보고 처리', exact: true })).toBeVisible();
  const table = page.getByRole('table', { name: '보고 표' });
  const row = table.getByRole('row').filter({ hasText: title });
  await expect(row).toBeVisible();
  await expect(row).toContainText('문제 보고');
  await expect(row).toContainText('접수됨');
  await expect(row).toContainText(who.name);
  await expect(table.getByRole('row').filter({ hasText: keyboardTitle })).toContainText(
    '개선 의견',
  );
  await expect(page.getByRole('tab', { name: /^열린 것 \d+$/ })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  const received = await tabCount(page, '접수됨');
  const checking = await tabCount(page, '확인 중');
  const open = await tabCount(page, '열린 것');
  expect(await unnamedControls(page.getByRole('main')), '문제 보고 처리').toEqual([]);
  await shot(page, '문제보고-04-처리-목록');

  // 줄을 펼쳐 보낸 글 그대로를 본다 — 조직의 것은 없다
  await table.getByRole('button', { name: `보고 ${title} 펼치기` }).click();
  await expect(table.getByText('두 번 눌러도 같습니다')).toBeVisible();
  await expect(table.getByText(/보던 화면: \//).first()).toBeVisible();
  await expect(table.getByText('서비스 버전')).toBeVisible();
  await shot(page, '문제보고-05-펼친-줄');

  // 편집 → 처리 상태를 확인 중으로 — 지금 상태와 같으면 단추가 꺼져 있다
  await table.getByRole('button', { name: '편집' }).click();
  const status = table.getByLabel('처리 상태');
  await expect(status).toHaveValue('접수됨');
  const apply = table.getByRole('button', { name: '처리 상태 바꾸기' });
  await expect(apply).toBeDisabled();
  await status.selectOption('확인 중');
  expect(await unnamedControls(page.getByRole('main')), '문제 보고 처리 — 편집').toEqual([]);
  await apply.click();
  await expect(page.getByRole('status').filter({ hasText: '상태를 바꿨습니다' })).toBeVisible();
  await expect(row.first()).toContainText('확인 중');
  // 초점은 그 줄로 돌아온다
  await expect(table.getByRole('button', { name: `보고 ${title} 펼치기` })).toBeFocused();

  // 탭의 건수 — 접수됨이 하나 줄고 확인 중이 하나 늘며, 열린 것은 그대로다
  expect(await tabCount(page, '접수됨')).toBe(received - 1);
  expect(await tabCount(page, '확인 중')).toBe(checking + 1);
  expect(await tabCount(page, '열린 것')).toBe(open);
  await page.getByRole('tab', { name: /^확인 중 \d+$/ }).click();
  await expect(table.getByRole('row').filter({ hasText: title }).first()).toBeVisible();
  await expect(table.getByRole('row').filter({ hasText: keyboardTitle })).toHaveCount(0);
  await shot(page, '문제보고-06-확인-중');

  // 휴대폰 폭 — 가로로 넘치지 않는다
  await page.setViewportSize({ width: 360, height: 780 });
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);
  await shot(page, '문제보고-07-처리-휴대폰');
  await page.setViewportSize({ width: 1440, height: 900 });
}
