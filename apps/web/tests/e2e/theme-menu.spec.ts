import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

// 테마 고르기 — 고르기 → 새로 고침 뒤 유지 → 키보드. 화면 취향은 기기에만 두므로 서버가 필요 없다:
// 로그인 · 목록은 대역 응답으로 준비한다(틀 전용 시험과 같은 방식). 화면 개발 서버(5173)만 띄우면 돈다.
// MLAA_THEME_SHOTS(폴더)를 주면 모양 · 색 테마마다 화면 사진을 남긴다.

const SHOTS = process.env.MLAA_THEME_SHOTS;
const PROJECT = 'prj-1';

async function start(page: Page) {
  await page.route('**/api/v1/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    // 홈 요약은 이 시험의 관심 밖이다 — 못 불러온 상태로 둔다(화면은 그 상태를 스스로 그린다)
    if (path === '/api/v1/me/home-summary') {
      return route.fulfill({
        status: 503,
        contentType: 'application/problem+json',
        body: JSON.stringify({ type: 'about:blank', title: '잠시 쓸 수 없음', status: 503 }),
      });
    }
    const data =
      path === '/api/v1/me'
        ? {
            id: 'account-1',
            kind: '작업',
            member_name: '시험 사용자',
            email: 'tester@example.com',
            org_id: 'org-1',
            org_name: '시험 조직',
          }
        : path === '/api/v1/me/permissions'
          ? { scope_kind: '조직', authz_version: 1, actions: [] }
          : path === '/api/v1/projects/' + PROJECT
            ? { id: PROJECT, name: '시험 프로젝트', key: 'TEST', archived: false, version: 1 }
            : { items: [], total: 0, page: 1, size: 50, gaps: {} };
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(data),
    });
  });
  await page.goto('/');
  await expect(page.getByRole('button', { name: '테마 고르기', exact: true })).toBeVisible();
}

const root = (page: Page) => page.locator('html');
const pick = async (page: Page, label: string) => {
  await page.getByRole('button', { name: '테마 고르기', exact: true }).click();
  await page.getByRole('radio', { name: label, exact: true }).check({ force: true });
  await page.keyboard.press('Escape');
};

async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  // 색이 바뀌는 전환(짧은 움직임)이 끝난 뒤에 찍는다
  await page.waitForTimeout(600);
  await page.screenshot({ path: join(SHOTS, name + '.png') });
}

test('색 테마를 고르면 바로 걸리고 새로 고쳐도 남는다 — 모양은 그대로다', async ({ page }) => {
  await start(page);
  await expect(root(page)).toHaveClass(/dark/);
  await expect(root(page)).not.toHaveAttribute('data-palette');
  await shot(page, '어두움-민트-조직');

  await pick(page, '바다');
  await expect(root(page)).toHaveAttribute('data-palette', 'ocean');
  await expect(root(page)).toHaveClass(/dark/);

  // 새로 고침 — 화면 코드가 뜨기 전에 문서 머리의 스크립트가 먼저 건다
  await page.reload({ waitUntil: 'commit' });
  await expect(root(page)).toHaveAttribute('data-palette', 'ocean');
  await expect(page.getByRole('button', { name: '테마 고르기', exact: true })).toBeVisible();
  await expect(root(page)).toHaveAttribute('data-palette', 'ocean');
  await shot(page, '어두움-바다-조직');

  await pick(page, '자두');
  await expect(root(page)).toHaveAttribute('data-palette', 'plum');
  await shot(page, '어두움-자두-조직');
  await pick(page, '노을');
  await shot(page, '어두움-노을-조직');

  await pick(page, '밝게');
  await expect(root(page)).not.toHaveClass(/dark/);
  await expect(root(page)).toHaveAttribute('data-palette', 'sunset');
  await shot(page, '밝음-노을-조직');

  await pick(page, '민트');
  await expect(root(page)).not.toHaveAttribute('data-palette');
});

test('키보드만으로 열고 고르고 닫는다', async ({ page }) => {
  await start(page);
  const button = page.getByRole('button', { name: '테마 고르기', exact: true });
  await button.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('radio', { name: '어둡게', exact: true })).toBeChecked();

  // 모양 묶음으로 들어가 화살표로 바꾼다
  await page.keyboard.press('Tab');
  await expect(page.getByRole('radio', { name: '어둡게', exact: true })).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(page.getByRole('radio', { name: '밝게', exact: true })).toBeChecked();
  await expect(root(page)).not.toHaveClass(/dark/);

  // 색 테마 묶음으로 넘어가 화살표로 바꾼다
  await page.keyboard.press('Tab');
  await expect(page.getByRole('radio', { name: '민트', exact: true })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(root(page)).toHaveAttribute('data-palette', 'ocean');

  await page.keyboard.press('Escape');
  await expect(page.getByRole('radio', { name: '밝게', exact: true })).toHaveCount(0);
});

test('표지 카드 — 조직 · 프로젝트 · 에이전트가 종류마다 그라데이션으로 보인다', async ({
  page,
}) => {
  await start(page);
  const card = (kind: string) => page.locator('.identity-card-' + kind).first();
  await expect(card('org')).toBeVisible();
  await expect(card('org')).toHaveCSS('background-image', /linear-gradient/);

  await page.goto('/projects/' + PROJECT);
  await expect(card('project')).toBeVisible();
  await expect(card('project')).toContainText('시험 프로젝트');
  await expect(card('project')).toHaveCSS('background-image', /linear-gradient/);
  await shot(page, '어두움-민트-프로젝트');

  // 넓은 화면(1440)은 처음 들어오면 에이전트 패널이 열려 있다(디자인 시스템 「기본 열림」)
  await expect(page.getByRole('button', { name: '에이전트 패널', exact: true })).toHaveAttribute(
    'aria-expanded',
    'true',
  );
  await expect(card('agent')).toBeVisible();
  await expect(card('agent')).toHaveCSS('background-image', /linear-gradient/);
  await shot(page, '어두움-민트-에이전트');
});
