import { expect, test, type Page } from '@playwright/test';
import { TOUR } from '../../src/shared/config/tour.generated';
import { addVirtualAuthenticator, collectFailures, shot, signupOwnerAndLogin } from './helpers';

// 로그인 전 화면 — 첫 주소 → 서비스 소개 → 시연 안내 → 기능 설명 → 가입 · 로그인, 로그인 뒤 상단 바의 소개 · 도움말.
// 진짜 서버(8080)와 화면 개발 서버(5173)에 붙는다.

async function settled(page: Page) {
  await expect(page.getByText('불러오는 중…')).toHaveCount(0);
}

/** 실패한 API 응답 가운데 뜻밖의 것 — 로그인 전 내 계정 401 · 아직 게시하지 않은 운영 고지 404는 뺀다 */
function unexpected(failed: string[]) {
  return failed.filter(
    (line) =>
      !/^401 GET \/api\/v1\/me /.test(line) &&
      !/^404 GET \/api\/v1\/public\/legal-documents /.test(line),
  );
}

test('로그인하지 않고 소개 세 화면을 거쳐 가입 · 로그인으로 간다', async ({ page }) => {
  const failed = collectFailures(page);

  await test.step('첫 주소로 오면 서비스 소개가 열린다', async () => {
    await page.goto('/');
    await expect(page).toHaveURL(/\/about$/);
    await expect(page).toHaveTitle('서비스 소개 — MLAA');
    await expect(page.getByRole('heading', { level: 1, name: 'MLAA' })).toBeVisible();
    const head = page.getByRole('banner');
    await expect(head.getByRole('link', { name: '소개' })).toBeVisible();
    await expect(head.getByRole('link', { name: '로그인' })).toBeVisible();
    await expect(page.getByRole('heading', { name: '운영 고지' })).toBeVisible();
    await settled(page);
    await shot(page, '소개-01-서비스-소개');
  });

  await test.step('시연 안내에서 열린 화면 수를 보고 흐름 하나를 펼친다', async () => {
    await page
      .getByRole('navigation', { name: '소개' })
      .getByRole('link', { name: '시연 안내' })
      .click();
    await expect(page).toHaveURL(/\/about\/tour$/);
    const sum = page.getByRole('region', { name: '요약' });
    await expect(sum.getByText(`${TOUR.screens.length}개`).first()).toBeVisible();
    const flow = TOUR.flows.find((item) => item.steps.length > 0)!;
    const toggle = page.getByRole('button', { name: `${flow.title} 펼치기` });
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByText(flow.steps[0] as string, { exact: true })).toBeVisible();
    await shot(page, '소개-02-시연-안내');
  });

  await test.step('기능 설명의 묶음에서 시연 안내의 그 묶음으로 간다', async () => {
    await page
      .getByRole('navigation', { name: '소개' })
      .getByRole('link', { name: '기능 설명' })
      .click();
    await expect(page).toHaveURL(/\/about\/features$/);
    // 지금 쓸 수 있는 묶음과 준비 중 묶음이 모두 보이고, 준비 중 묶음에는 링크가 없다
    const ready = TOUR.features.find((f) => f.open)!;
    const planned = TOUR.features.find((f) => !f.open)!;
    const readyCard = page.getByRole('region', { name: ready.name });
    const plannedCard = page.getByRole('region', { name: planned.name });
    await expect(readyCard.getByText('지금 쓸 수 있음')).toBeVisible();
    await expect(plannedCard.getByText('준비 중')).toBeVisible();
    await expect(plannedCard.getByRole('link')).toHaveCount(0);
    await expect(page.getByText('준비 중', { exact: true })).toHaveCount(
      TOUR.features.filter((f) => !f.open).length,
    );
    const cards = page.getByRole('link', { name: '시연 안내에서 해 보기' });
    await expect(cards).toHaveCount(TOUR.features.filter((f) => f.open).length);
    const target = TOUR.features.find((f) => f.open)!.anchor!;
    await cards.first().click();
    await expect(page).toHaveURL(new RegExp(`/about/tour#${target}$`));
    await expect(page.locator(`[id="${target}"]`)).toBeFocused();
  });

  await test.step('시작 단추는 가입으로, 머리의 소개는 서비스 소개로 간다', async () => {
    await page.goto('/about');
    await page.getByRole('link', { name: '무료로 시작하기' }).click();
    await expect(page).toHaveURL(/\/signup$/);
    await expect(page.getByRole('heading', { name: '가입', exact: true })).toBeVisible();
    await page.getByRole('banner').getByRole('link', { name: '소개' }).click();
    await expect(page).toHaveURL(/\/about$/);
    await page.getByRole('banner').getByRole('link', { name: '로그인' }).click();
    await expect(page.getByRole('heading', { name: '로그인' })).toBeVisible();
  });

  await test.step('바닥의 이용약관 · 처리방침이 그 화면을 연다', async () => {
    await page.goto('/about');
    await page.getByRole('contentinfo').getByRole('link', { name: '이용약관' }).click();
    await expect(page.getByRole('heading', { level: 1, name: '이용약관' })).toBeVisible();
    await settled(page);
    await expect(page.getByRole('table', { name: '변경 이력' })).toBeVisible();
    await page.getByRole('contentinfo').getByRole('link', { name: '개인정보 처리방침' }).click();
    await expect(page.getByRole('heading', { level: 1, name: '개인정보 처리방침' })).toBeVisible();
  });

  console.log(`실패한 API 응답(전부): ${JSON.stringify(failed, null, 1)}`);
  expect(unexpected(failed)).toEqual([]);
});

test('휴대폰 폭에서 머리는 한 줄이고 가로 스크롤이 없다', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  for (const path of ['/about', '/about/features', '/about/tour', '/terms']) {
    await page.goto(path);
    await settled(page);
    const size = await page.evaluate(() => ({
      scroll: document.documentElement.scrollWidth,
      client: document.documentElement.clientWidth,
      head: document.querySelector('header')!.getBoundingClientRect().height,
    }));
    expect(size.scroll, path).toBeLessThanOrEqual(size.client);
    expect(size.head, path).toBeLessThanOrEqual(56);
  }
  await shot(page, '소개-03-휴대폰-시연-안내');
});

test('로그인한 뒤 상단 바의 소개 · 도움말로 서비스 소개에 가고 내 대시보드로 돌아온다', async ({
  page,
  context,
}) => {
  await addVirtualAuthenticator(context, page);
  await signupOwnerAndLogin(page, `about-${Date.now()}`);
  await page.getByRole('button', { name: '소개 · 도움말' }).click();
  await page.getByRole('link', { name: '서비스 소개' }).click();
  await expect(page).toHaveURL(/\/about$/);
  const head = page.getByRole('banner');
  await expect(head.getByRole('link', { name: '내 대시보드' })).toBeVisible();
  await expect(head.getByRole('link', { name: '로그인' })).toHaveCount(0);
  await head.getByRole('link', { name: '내 대시보드' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { name: '프로젝트' })).toBeVisible();
});
