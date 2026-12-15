import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  activateMember,
  addVirtualAuthenticator,
  collectFailures,
  issueMember,
  signupOwnerAndLogin,
  enterRequirements,
} from './helpers';

// 요구 화면을 글쇠만으로 쓰고, 화면마다 이름 없는 조작이 없는지 본다.
// 접근성 트리(ariaSnapshot)에서 단추 · 링크 · 입력 · 고름 · 탭이 이름 없이 나오면 실패한다.
// 키보드 흐름: 목록 → [요구 만들기] → 이름 적기 → [저장] → 상세 → 수용 기준 탭 → 줄 더하기 → 저장 → 편집 패널
// → 목록의 빠른 줄(이름 · 분류만 넣고 Enter) → 묶음 머리 접고 펴기.

const CONTROLS =
  'button|link|textbox|checkbox|radio|combobox|tab|switch|spinbutton|searchbox|menuitem|img';
const UNNAMED = new RegExp(`^\\s*- (${CONTROLS})(\\s*\\[[^\\]]*\\])*\\s*(:.*)?$`);

/** 이름 없이 나온 조작 줄 — 접근성 트리의 「- button」처럼 따옴표 이름이 없는 줄 */
async function unnamedControls(scope: Locator): Promise<string[]> {
  const tree = await scope.ariaSnapshot();
  return tree.split('\n').filter((line) => UNNAMED.test(line));
}

/** Tab만 눌러 목표에 초점이 갈 때까지 — 마우스를 쓰지 않는다 */
async function tabTo(page: Page, target: Locator, limit = 200) {
  // 화면이 읽기를 마친 뒤에 걷는다 — 읽는 중에 초점이 머리로 옮겨 가면 걸음이 헛돈다
  await page.waitForLoadState('networkidle');
  for (let step = 0; step < limit; step += 1) {
    if (await target.evaluate((el) => el === document.activeElement).catch(() => false)) return;
    await page.keyboard.press('Tab');
  }
  await expect(target).toBeFocused();
}

test('키보드만으로 요구를 만들고 수용 기준 줄을 더한다 — 화면마다 조작에 이름이 있다', async ({
  page,
  context,
  browser,
}) => {
  test.setTimeout(240_000);
  const tag = String(Date.now());
  await addVirtualAuthenticator(context, page);
  await signupOwnerAndLogin(page, tag);
  const issued = await issueMember(page, tag, '조직 관리자');

  const memberContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const m = await memberContext.newPage();
  await addVirtualAuthenticator(memberContext, m);
  const failures = collectFailures(m);
  await activateMember(m, issued, { standInForCheck: false });
  await m.getByRole('button', { name: '프로젝트 만들기' }).click();
  await m.getByLabel('프로젝트 이름').fill(`글쇠 시험 ${tag.slice(-6)}`);
  await m.getByRole('button', { name: '만들기', exact: true }).click();
  await enterRequirements(m);
  // 화면마다 바로 견준다(멈추지 않음) — 실패하면 어느 화면의 어느 조작인지 모두 나온다
  const sweep = async (name: string) => {
    expect.soft(await unnamedControls(m.locator('body')), name).toEqual([]);
  };
  await sweep('요구 목록(빈)');

  // 목록 → [요구 만들기] — 글쇠로 열고 적고 저장한다
  await tabTo(m, m.getByRole('button', { name: '요구 만들기', exact: true }));
  await m.keyboard.press('Enter');
  const panel = m.getByRole('complementary', { name: '요구 만들기' });
  await expect(panel).toBeVisible();
  await sweep('요구 만들기 패널');
  await tabTo(m, panel.getByLabel('이름'));
  await m.keyboard.type('글쇠로 만든 요구');
  await tabTo(m, panel.getByRole('button', { name: '저장' }));
  await m.keyboard.press('Enter');
  await expect(m.getByRole('heading', { name: /^REQ-\d+ 글쇠로 만든 요구$/ })).toBeVisible();
  await expect(m.getByText('불러오는 중')).toHaveCount(0);
  await sweep('요구 상세');

  // 수용 기준 탭 → 줄 더하기 → 내용 적기 → 우선순위 · 중요도 고르기 → 검증 방법 확인란(Space) → 저장(Enter)
  // 탭 줄은 고른 탭 하나만 Tab 차례에 있고, 탭 사이는 화살표로 옮긴다(옮기면 바로 열린다)
  const criteriaTab = m.getByRole('tab', { name: /^수용 기준(?: \d+)?$/ });
  const tabList = m.getByRole('tablist').filter({ has: criteriaTab });
  for (let step = 0; step < 6; step += 1) {
    if ((await criteriaTab.getAttribute('aria-selected')) === 'true') break;
    await tabTo(m, tabList.getByRole('tab', { selected: true }));
    await m.keyboard.press('ArrowRight');
    await expect(tabList.getByRole('tab', { selected: true })).toBeFocused();
  }
  await expect(criteriaTab).toHaveAttribute('aria-selected', 'true');
  await expect(criteriaTab).toBeFocused();
  await tabTo(m, m.getByRole('button', { name: '수용 기준 더하기' }));
  await m.keyboard.press('Enter');
  await tabTo(m, m.getByLabel('새 수용 기준 줄'));
  await m.keyboard.type('초대 코드 없이 가입하면 거부한다');
  // 우선순위 · 중요도는 처음 값이 없다 — 방향키로 첫 값을 고른다
  for (const [name, value] of [
    ['우선순위', '1'],
    ['중요도', '필수'],
  ]) {
    const select = m.getByRole('combobox', { name, exact: true });
    await tabTo(m, select);
    await m.keyboard.press('ArrowDown');
    await expect(select).toHaveValue(value);
  }
  await tabTo(m, m.getByRole('checkbox', { name: '시험' }));
  await m.keyboard.press('Space');
  await expect(m.getByRole('checkbox', { name: '시험' })).toBeChecked();
  await sweep('수용 기준 줄 안 편집');
  await tabTo(m, m.getByRole('button', { name: '수용 기준 저장' }));
  await m.keyboard.press('Enter');
  await expect(m.getByText('버전 2', { exact: true })).toBeVisible();
  await sweep('수용 기준 탭');

  // 편집 패널 — 요구의 중요도는 줄에서 계산한 값(필수)을 읽기만 한다
  await tabTo(m, m.getByRole('button', { name: '편집', exact: true }));
  await m.keyboard.press('Enter');
  const editor = m.getByRole('complementary', { name: '요구 편집' });
  await expect(editor).toBeVisible();
  await expect(editor.locator('[data-design-id="PG-REQ-04:pri"]')).toContainText('필수');
  await sweep('요구 편집 패널');
  await tabTo(m, editor.getByRole('button', { name: '취소', exact: true }));
  await m.keyboard.press('Enter');
  await expect(editor).toHaveCount(0);

  // 목록 — 줄을 글쇠로 골라 옆 상세를 연다
  await m.goto(new URL(m.url()).pathname.replace(/\/requirements\/.*$/, '/requirements'));
  const row = m.getByRole('button', { name: '글쇠로 만든 요구', exact: true });
  await expect(row).toBeVisible();
  await sweep('요구 목록');

  // 빠른 줄 — [빠른 줄 더하기] → 분류 고르기(화살표) → 이름 적고 Enter → 이름 칸이 비고 초점이 남아 다음 줄을 적는다
  await tabTo(m, m.getByRole('button', { name: '빠른 줄 더하기' }));
  await m.keyboard.press('Enter');
  const quick = m.getByRole('form', { name: '빠른 줄 더하기' });
  const quickName = quick.getByLabel('새 요구 이름');
  await expect(quickName).toBeFocused();
  await expect(quick.getByLabel('새 요구 기능 영역')).not.toHaveValue('');
  await m.keyboard.press('Tab');
  await expect(quick.getByLabel('새 요구 분류')).toBeFocused();
  await m.keyboard.press('ArrowDown');
  await expect(quick.getByLabel('새 요구 분류')).toHaveValue('기능');
  await m.keyboard.press('Shift+Tab');
  await expect(quickName).toBeFocused();
  await m.keyboard.type('글쇠로 빠르게 더한 요구');
  await m.keyboard.press('Enter');
  await expect(quick.getByText('더했습니다')).toBeVisible();
  await expect(quickName).toHaveValue('');
  await expect(quickName).toBeFocused();
  await expect(
    m.getByRole('button', { name: '글쇠로 빠르게 더한 요구', exact: true }),
  ).toBeVisible();
  await sweep('요구 목록 빠른 줄');

  // 묶음 머리 — 글쇠로 접고 편다(처음 묶기는 분류 목차: 기능은 기능 영역마다)
  const groupHead = m.getByRole('button', { name: /^공통 \d+$/ });
  await expect(groupHead).toHaveAttribute('aria-expanded', 'true');
  await tabTo(m, groupHead);
  await m.keyboard.press('Enter');
  await expect(groupHead).toHaveAttribute('aria-expanded', 'false');
  await expect(row).toHaveCount(0);
  await m.keyboard.press('Enter');
  await expect(groupHead).toHaveAttribute('aria-expanded', 'true');
  await expect(row).toBeVisible();
  await tabTo(m, row);
  await m.keyboard.press('Enter');
  await expect(m.getByRole('complementary', { name: '고른 요구' })).toBeVisible();
  await sweep('요구 목록 옆 상세');

  // 기능 영역 편집 패널
  await tabTo(m, m.getByRole('button', { name: /^기능 영역 편집 — / }).first());
  await m.keyboard.press('Enter');
  await expect(m.getByRole('complementary', { name: '기능 영역 편집' })).toBeVisible();
  await sweep('기능 영역 편집 패널');

  // 문서 보기
  const projectPath = new URL(m.url()).pathname.replace(/\/requirements.*$/, '');
  await m.goto(`${projectPath}/documents/requirements`);
  await expect(m.getByRole('article', { name: '요구사항 정의서' })).toBeVisible();
  await sweep('요구사항 문서 보기');

  // 로그인 전의 401 · 공개 고지 조회 404는 이 흐름의 일이 아니다 — 프로젝트 안의 요청만 본다
  expect(
    failures.filter((line) =>
      /\/api\/v1\/(projects|records|trace-links|approvals|change-requests)/.test(line),
    ),
  ).toEqual([]);
  await memberContext.close();
});
