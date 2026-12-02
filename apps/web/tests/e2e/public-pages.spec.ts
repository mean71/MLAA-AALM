import { expect, test, type Page } from '@playwright/test';
import { TOUR } from '../../src/shared/config/tour.generated';
import { addVirtualAuthenticator, collectFailures, shot, signupOwnerAndLogin } from './helpers';

// 로그인 전 화면 — 첫 주소의 메인 페이지 → 화면 둘러보기 → 서비스 설명(기능 설명 · 시연 안내) → 가입 · 로그인,
// 로그인 뒤 상단 바의 소개 · 도움말. 진짜 서버(8080)와 화면 개발 서버(5173)에 붙는다.

const MAIN_TITLE = /사람은 목표를, AI는 구현을/;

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

test('로그인하지 않고 메인 페이지에서 화면을 둘러보고 서비스 설명을 거쳐 가입 · 로그인으로 간다', async ({
  page,
}) => {
  const failed = collectFailures(page);

  await test.step('첫 주소는 주소가 바뀌지 않고 메인 페이지다', async () => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1, name: MAIN_TITLE })).toBeVisible();
    await expect(page).toHaveURL(/\/$/);
    const head = page.getByRole('banner');
    await expect(head.getByRole('link', { name: '소개' })).toBeVisible();
    await expect(head.getByRole('link', { name: '로그인' })).toBeVisible();
    await settled(page);
    await shot(page, '메인-01-첫-화면');
  });

  await test.step('화면 둘러보기에서 승인과 변경 비교를 고른다', async () => {
    await page.getByRole('link', { name: '화면 둘러보기' }).click();
    await expect(page).toHaveURL(/#lp-tour$/);
    const list = page.getByRole('tablist', { name: '둘러볼 화면' });
    await list.getByRole('tab', { name: '승인과 변경 비교' }).click();
    await expect(list.getByRole('tab', { name: '승인과 변경 비교' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(
      page.getByRole('heading', { level: 3, name: '정하는 것은 사람입니다' }),
    ).toBeVisible();
    await shot(page, '메인-02-화면-둘러보기');
  });

  await test.step('머리의 소개는 서비스 설명의 기능 설명이다 — 준비 중 묶음에는 링크가 없다', async () => {
    await page.getByRole('banner').getByRole('link', { name: '소개' }).click();
    await expect(page).toHaveURL(/\/about$/);
    await expect(
      page.getByRole('heading', { level: 1, name: '무엇을 할 수 있나요' }),
    ).toBeVisible();
    const planned = TOUR.features.find((f) => !f.open)!;
    const plannedCard = page.getByRole('region', { name: planned.headline });
    await expect(plannedCard.getByText('준비 중')).toBeVisible();
    await expect(plannedCard.getByRole('link')).toHaveCount(0);
    await expect(page.getByText('지금 쓸 수 있음')).toHaveCount(0);
    const tries = page.getByRole('link', { name: '시연 안내에서 해 보기' });
    await expect(tries).toHaveCount(TOUR.features.filter((f) => f.open).length);
    const target = TOUR.features.find((f) => f.open)!.anchor!;
    await tries.first().click();
    await expect(page).toHaveURL(new RegExp(`/about/tour#${target}$`));
    await expect(page.locator(`[id="${target}"]`)).toBeFocused();
  });

  await test.step('시연 안내에서 열린 화면 수를 보고 흐름 하나를 펼친다', async () => {
    const sum = page.getByRole('region', { name: '요약' });
    await expect(sum.getByText(`${TOUR.screens.length}개`).first()).toBeVisible();
    const flow = TOUR.flows.find((item) => item.steps.length > 0)!;
    const toggle = page.getByRole('button', { name: `${flow.title} 펼치기` });
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByText(flow.steps[0] as string, { exact: true })).toBeVisible();
  });

  await test.step('옮긴 주소 · 시작 단추 · 바닥의 약관이 제 화면으로 간다', async () => {
    await page.goto('/about/features');
    await expect(page).toHaveURL(/\/about$/);
    await page.goto('/');
    await page.getByRole('link', { name: '무료로 시작하기' }).first().click();
    await expect(page).toHaveURL(/\/signup$/);
    await expect(page.getByRole('heading', { name: '가입', exact: true })).toBeVisible();
    // 로그인 전 화면에도 공개 화면과 같은 바닥이 있다
    await expect(
      page.getByRole('contentinfo').getByRole('link', { name: '개인정보 처리방침' }),
    ).toBeVisible();
    await page.getByRole('banner').getByRole('link', { name: 'MLAA' }).click();
    await expect(page.getByRole('heading', { level: 1, name: MAIN_TITLE })).toBeVisible();
    await page.getByRole('contentinfo').getByRole('link', { name: '이용약관' }).click();
    await expect(page.getByRole('heading', { level: 1, name: '이용약관' })).toBeVisible();
    await settled(page);
    await expect(page.getByRole('table', { name: '변경 이력' })).toBeVisible();
  });

  console.log(`실패한 API 응답(전부): ${JSON.stringify(failed, null, 1)}`);
  expect(unexpected(failed)).toEqual([]);
});

test('휴대폰 폭에서 머리는 한 줄이고 가로 스크롤이 없다', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const path of ['/', '/about', '/about/tour', '/terms']) {
    await page.goto(path);
    await settled(page);
    const size = await page.evaluate(() => ({
      scroll: document.documentElement.scrollWidth,
      client: document.documentElement.clientWidth,
      head: document.querySelector('header')!.getBoundingClientRect().height,
    }));
    expect(size.scroll, path).toBeLessThanOrEqual(size.client);
    expect(size.head, path).toBeLessThanOrEqual(64);
  }
  await page.goto('/');
  // 첫 화면에 제목과 시작 단추가 접히지 않고 보인다
  await expect(page.getByRole('heading', { level: 1, name: MAIN_TITLE })).toBeInViewport();
  await expect(page.getByRole('link', { name: '무료로 시작하기' }).first()).toBeInViewport();
  await shot(page, '메인-03-휴대폰-첫-화면');
});

test('로그인한 뒤 첫 주소는 대시보드이고, 소개 · 도움말로 서비스 설명에 갔다가 내 대시보드로 돌아온다', async ({
  page,
  context,
}) => {
  await addVirtualAuthenticator(context, page);
  await signupOwnerAndLogin(page, `about-${Date.now()}`);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: '프로젝트' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: MAIN_TITLE })).toHaveCount(0);
  await page.getByRole('button', { name: '소개 · 도움말' }).click();
  await page.getByRole('link', { name: '기능 설명' }).click();
  await expect(page).toHaveURL(/\/about$/);
  const head = page.getByRole('banner');
  await expect(head.getByRole('link', { name: '내 대시보드' })).toBeVisible();
  await expect(head.getByRole('link', { name: '로그인' })).toHaveCount(0);
  await head.getByRole('link', { name: '내 대시보드' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { name: '프로젝트' })).toBeVisible();
});
