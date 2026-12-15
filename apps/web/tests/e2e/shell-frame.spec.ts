import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
test.use({ actionTimeout: 8000 });
const fixture = '/tests/e2e/fixtures/shell.html';
const widths = [320, 760, 761, 1023, 1024, 1439, 1440, 1920];
const expected = [
  [320, 320, 320, 320, 320, 320],
  [760, 760, 760, 760, 760, 760],
  [713, 601, 713, 601, 713, 601],
  [975, 815, 975, 815, 975, 815],
  [976, 816, 640, 816, 640, 816],
  [1391, 1231, 1031, 871, 695, 895],
  [1392, 1232, 1032, 872, 696, 896],
  [1872, 1712, 1512, 1352, 1176, 1016],
];
async function start(page: Page, width: number, rail = false) {
  await page.setViewportSize({ width, height: 900 });
  // 넓은 화면은 처음 들어오면 에이전트 패널이 열린다 — 틀 시험은 패널 상태를 스스로 열고 닫아 정하므로 한 번 닫아 둔 기억에서 시작한다
  await page.addInitScript(() => {
    if (localStorage.getItem('mlaa.agent.open') === null)
      localStorage.setItem('mlaa.agent.open', '0');
  });
  await page.route('**' + fixture, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: readFileSync(new URL('./fixtures/shell.html', import.meta.url), 'utf8'),
    }),
  );
  // 틀 전용 시험은 로그인·목록 대역을 스스로 준비한다. 실제 서버 흐름과 세션을 공유하지 않는다.
  await page.route('**/api/v1/**', (route) => {
    const url = new URL(route.request().url());
    const data =
      url.pathname === '/api/v1/me'
        ? {
            id: 'account-1',
            kind: '작업',
            member_name: '시험 사용자',
            organization_id: 'org-1',
            organization_name: '시험 조직',
          }
        : { items: [], total: 0, page: 1, size: 50, gaps: {} };
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(data),
    });
  });
  await page.goto(fixture);
  await expect(page.getByRole('button', { name: '에이전트 열기', exact: true })).toBeVisible();
  if (
    width > 1023 &&
    rail &&
    (await page.getByRole('button', { name: '메뉴 접기', exact: true }).count())
  )
    await page.getByRole('button', { name: '메뉴 접기', exact: true }).click();
  if (width > 760 && width < 1024 && !rail)
    await page.getByRole('button', { name: '메뉴 펴기', exact: true }).click();
}
async function inspect(page: Page) {
  return page.evaluate(() => {
    const rect = (el: Element) => {
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height, right: r.right, bottom: r.bottom };
    };
    const main = document.querySelector<HTMLElement>('#main')!;
    return {
      widths: [document.documentElement, document.body, document.getElementById('fixture')!].map(
        (el) => [el.scrollWidth, el.clientWidth],
      ),
      windowY: window.scrollY,
      content: rect(main),
      top: rect(document.querySelector('.shell-topbar')!),
      menu: document.querySelector('#side-menu')
        ? rect(document.querySelector('#side-menu')!)
        : null,
      boxes: Array.from(document.querySelectorAll('[data-shell-region]'))
        .filter(
          (el) => el.getClientRects().length && !el.closest('dialog:not(.shell-panel-docked)'),
        )
        .map(rect),
      docked: Array.from(document.querySelectorAll('.shell-panel-docked[open],.shell-agent-rail'))
        .length,
    };
  });
}
for (const [i, width] of widths.entries())
  test('창 폭 ' + width + ' × 패널 세 상태 × 메뉴 두 상태', async ({ page }) => {
    for (const count of [0, 1, 2])
      for (const choice of [0, 1]) {
        await page.evaluate(() => localStorage.clear()).catch(() => {});
        await start(page, width, choice === 0);
        if (count === 2)
          await page.getByRole('button', { name: '옆 패널 열기', exact: true }).click();
        if (count > 0) {
          // 모달 시트를 닫지 않고 두 번째 요청을 만들기 위한 실제 단추의 클릭 처리.
          if (width <= 760 && count === 2)
            await page
              .getByRole('button', { name: '에이전트 열기', exact: true })
              .evaluate((el: HTMLElement) => el.click());
          else {
            const trigger = page.getByRole('button', { name: '에이전트 열기', exact: true });
            await trigger.focus();
            await trigger.press('Enter');
          }
        }
        await expect
          .poll(async () => Math.round((await page.locator('#main').boundingBox())!.width))
          .toBe(expected[i][count * 2 + choice]);
        if (width <= 760 && count)
          await expect(
            page.getByRole('dialog', { name: '에이전트', exact: true }),
          ).toHaveJSProperty('clientWidth', width - 1);
        const before = await inspect(page);
        for (const [scroll, client] of before.widths) expect(scroll).toBeLessThanOrEqual(client);
        expect(before.windowY).toBe(0);
        if (before.docked) expect(before.content.width).toBeGreaterThanOrEqual(640);
        for (let a = 0; a < before.boxes.length; a++)
          for (let b = a + 1; b < before.boxes.length; b++) {
            const x = before.boxes[a],
              y = before.boxes[b];
            expect(
              x.right <= y.x + 1 ||
                y.right <= x.x + 1 ||
                x.bottom <= y.y + 1 ||
                y.bottom <= x.y + 1,
            ).toBeTruthy();
          }
        await page.locator('#main').evaluate((el) => {
          el.scrollTop = el.scrollHeight;
        });
        await expect
          .poll(() => page.locator('#main').evaluate((el) => el.scrollTop))
          .toBeGreaterThan(0);
        const after = await inspect(page);
        expect(after.top).toEqual(before.top);
        expect(after.menu).toEqual(before.menu);
        expect(after.windowY).toBe(0);
        if (width <= 760) {
          for (let n = 0; n < count; n++) await page.keyboard.press('Escape');
          await page.getByRole('button', { name: '메뉴 펴기', exact: true }).click();
          await expect(page.locator('.shell-menu-drawer')).toBeVisible();
          await page.keyboard.press('Escape');
          await expect(page.getByRole('button', { name: '메뉴 펴기', exact: true })).toBeFocused();
        }
      }
  });
test('메뉴는 구간 안에서 유지되고 구간마다 선택을 기억한다', async ({ page }) => {
  await start(page, 1023, true);
  await page.getByRole('button', { name: '메뉴 펴기', exact: true }).click();
  await page.setViewportSize({ width: 761, height: 900 });
  await expect(page.getByRole('button', { name: '메뉴 접기', exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: '메뉴 접기', exact: true })).toBeVisible();
  await page.setViewportSize({ width: 1920, height: 900 });
  await expect(page.getByRole('button', { name: '메뉴 접기', exact: true })).toBeVisible();
  await page.setViewportSize({ width: 1024, height: 900 });
  await expect(page.getByRole('button', { name: '메뉴 접기', exact: true })).toBeVisible();
});
test('덮개 초점·최상위 Esc·휴대폰 가둠·영역 이동', async ({ page }) => {
  await start(page, 1024);
  const opener = page.getByRole('button', { name: '옆 패널 열기', exact: true });
  await opener.click();
  await expect(page.getByLabel('상세 선택')).toBeFocused();
  await page.getByRole('button', { name: '에이전트 열기', exact: true }).click();
  await expect(page.getByLabel('패널 입력')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: '읽기 상세', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(opener).toBeFocused();
  await opener.click();
  await page.getByRole('button', { name: '메뉴 접기', exact: true }).focus();
  await expect(page.getByRole('button', { name: '메뉴 접기', exact: true })).toBeFocused();
  await page.keyboard.press('Escape');
  await page.locator('.shell-topbar').focus();
  await page.keyboard.press('F6');
  await expect(page.locator('#side-menu')).toBeFocused();
  await page.keyboard.press('F6');
  await expect(page.locator('#main')).toBeFocused();
  await page.keyboard.press('Shift+F6');
  await expect(page.locator('#side-menu')).toBeFocused();
  await page.setViewportSize({ width: 320, height: 900 });
  await page.getByRole('button', { name: '에이전트 열기', exact: true }).click();
  const modal = page.getByRole('dialog', { name: '에이전트', exact: true });
  await expect(modal).toHaveAttribute('aria-modal', 'true');
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press('Tab');
    expect(await modal.evaluate((el) => el.contains(document.activeElement))).toBeTruthy();
  }
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: '에이전트 열기', exact: true })).toBeFocused();
});
test('선호 폭·접힘·입력과 선택은 좁아졌다 넓어져도 남는다', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('mlaa.agent.width', '480');
    localStorage.setItem('mlaa.menu.collapsed', '1');
  });
  await start(page, 1439);
  // 시작 상태가 이미 아이콘 줄이다.
  await page.getByRole('button', { name: '옆 패널 열기', exact: true }).click();
  await page.getByRole('button', { name: '에이전트 열기', exact: true }).click();
  await page.getByLabel('패널 입력').fill('남길 입력');
  for (const [width, shown] of [
    [1439, 415],
    [1440, 416],
    [1920, 480],
    [760, 760],
    [761, 480],
    [1439, 415],
  ]) {
    await page.setViewportSize({ width, height: 900 });
    await expect
      .poll(async () =>
        Math.round(
          (await page
            .getByRole('region', { name: '에이전트', exact: true })
            .or(page.getByRole('dialog', { name: '에이전트', exact: true }))
            .boundingBox())!.width,
        ),
      )
      .toBe(shown);
    await expect(page.getByLabel('패널 입력')).toHaveValue('남길 입력');
    expect(await page.evaluate(() => localStorage.getItem('mlaa.agent.width'))).toBe('480');
  }
  await page.getByRole('separator', { name: '에이전트 패널 폭' }).focus();
  await page.keyboard.press('ArrowRight');
  expect(await page.evaluate(() => localStorage.getItem('mlaa.agent.width'))).toBe('399');
  await page.getByRole('button', { name: '에이전트 패널 접기', exact: true }).click();
  await expect(page.locator('.shell-agent-rail')).toHaveCSS('width', '60px');
  await page.getByRole('button', { name: '에이전트 패널 펴기', exact: true }).click();
  await expect(page.getByLabel('패널 입력')).toHaveValue('남길 입력');
});

test('업무 편집은 본문 자리의 최소 합에서 쌓이고 덮개가 되지 않는다', async ({ page }) => {
  await start(page, 1920);
  await page.getByRole('button', { name: '요구 만들기', exact: true }).click();
  const editor = page.locator('[data-screen-id="PG-REQ-04"]');
  await expect(editor).toBeVisible();
  const pair = editor.locator('..');
  const list = pair.locator(':scope > div').first();
  const stacked = async () => {
    const a = (await list.boundingBox())!,
      b = (await editor.boundingBox())!;
    return b.y > a.y + 1;
  };
  expect(await stacked()).toBe(false);
  await page.getByRole('button', { name: '옆 패널 열기', exact: true }).click();
  await page.getByRole('button', { name: '에이전트 열기', exact: true }).click();
  await expect.poll(stacked).toBe(true);
  expect(await editor.evaluate((el) => el.closest('dialog'))).toBeNull();
  await page.getByRole('button', { name: '에이전트 닫기', exact: true }).click();
  await page.getByRole('button', { name: '읽기 상세 닫기', exact: true }).click();
  for (const width of [655, 656, 657]) {
    await pair.locator('..').evaluate((el: HTMLElement, width) => {
      el.style.width = width + 'px';
    }, width);
    await expect.poll(stacked).toBe(width < 656);
    if (width >= 656) {
      expect((await list.boundingBox())!.width).toBeGreaterThanOrEqual(320);
      expect((await editor.boundingBox())!.width).toBeGreaterThanOrEqual(320);
    }
  }
});

test.describe('왼쪽 메뉴 너비 조절', () => {
  const bar = (page: Page) => page.getByRole('separator', { name: '메뉴 너비' });
  const menuBox = async (page: Page) =>
    Math.round((await page.locator('#side-menu').boundingBox())!.width);
  const drag = async (page: Page, to: number) => {
    const box = (await bar(page).boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, 300);
    await page.mouse.down();
    await page.mouse.move(to, 300, { steps: 6 });
    await page.mouse.up();
  };
  test('끌어 넓히고 좁히면 본문이 함께 줄고 늘며, 새로 고쳐도 너비가 남는다', async ({ page }) => {
    await start(page, 1440);
    expect(await menuBox(page)).toBe(208);
    const wide = Math.round((await page.locator('#main').boundingBox())!.width);
    await drag(page, 256);
    expect(await menuBox(page)).toBe(256);
    expect(Math.round((await page.locator('#main').boundingBox())!.width)).toBe(wide - 48);
    await drag(page, 120);
    expect(await menuBox(page)).toBe(160);
    await drag(page, 180);
    expect(await menuBox(page)).toBe(180);
    await page.reload();
    await expect(bar(page)).toHaveAttribute('aria-valuenow', '180');
    expect(await menuBox(page)).toBe(180);
  });
  test('하한과 아이콘 줄 가운데보다 왼쪽으로 끌면 접히고, 오른쪽으로 끌면 펴진다', async ({
    page,
  }) => {
    await start(page, 1440);
    await drag(page, 90);
    expect(await menuBox(page)).toBe(48);
    await expect(page.getByRole('button', { name: '메뉴 펴기', exact: true })).toBeVisible();
    await drag(page, 230);
    expect(await menuBox(page)).toBe(230);
    await expect(page.getByRole('button', { name: '메뉴 접기', exact: true })).toBeVisible();
  });
  test('경계에 초점을 두고 화살표 · Home · End · Enter로 조절하고 두 번 누르면 기본값이다', async ({
    page,
  }) => {
    await start(page, 1440);
    await bar(page).focus();
    await page.keyboard.press('ArrowRight');
    expect(await menuBox(page)).toBe(216);
    await page.keyboard.press('Home');
    expect(await menuBox(page)).toBe(160);
    await page.keyboard.press('ArrowLeft');
    expect(await menuBox(page)).toBe(48);
    await expect(bar(page)).toHaveAttribute('aria-valuetext', '아이콘 줄로 접힘');
    await page.keyboard.press('ArrowRight');
    expect(await menuBox(page)).toBe(160);
    await page.keyboard.press('End');
    expect(await menuBox(page)).toBe(256);
    await bar(page).dblclick();
    expect(await menuBox(page)).toBe(208);
    await expect(bar(page)).toHaveAttribute('aria-valuetext', '메뉴 너비 208픽셀');
  });
  test('화면 폭이 좁으면 상한이 본문 최소 폭에 맞춰 줄고, 휴대폰 서랍에는 경계가 없다', async ({
    page,
  }) => {
    await start(page, 861);
    await bar(page).focus();
    await page.keyboard.press('End');
    expect(await menuBox(page)).toBe(221);
    await page.setViewportSize({ width: 375, height: 800 });
    await expect(bar(page)).toHaveCount(0);
    await page.getByRole('button', { name: '메뉴 펴기', exact: true }).click();
    expect(await menuBox(page)).toBe(288);
    await expect(bar(page)).toHaveCount(0);
  });
});

test.describe('앱 틀의 접근성 · 키보드', () => {
  test('이름 없는 조작 요소가 없다', async ({ page }) => {
    await start(page, 1440);
    const unnamed = await page.evaluate(() => {
      const nameOf = (el: Element) => {
        const label = el.getAttribute('aria-label');
        if (label?.trim()) return label.trim();
        const by = el.getAttribute('aria-labelledby');
        if (by)
          return by
            .split(' ')
            .map((id) => document.getElementById(id)?.textContent ?? '')
            .join(' ')
            .trim();
        const id = el.getAttribute('id');
        const wrapper =
          el.closest('label') ?? (id ? document.querySelector(`label[for="${id}"]`) : null);
        if (wrapper?.textContent?.trim()) return wrapper.textContent.trim();
        return (el.textContent ?? '').trim() || (el.getAttribute('title') ?? '').trim();
      };
      return [
        ...document.querySelectorAll(
          'button, a[href], input:not([type=hidden]), select, textarea, [role=button], [role=separator], [role=tab]',
        ),
      ]
        .filter((el) => (el as HTMLElement).offsetParent !== null || el.getClientRects().length > 0)
        .filter((el) => !nameOf(el))
        .map((el) => el.outerHTML.slice(0, 120));
    });
    expect(unnamed).toEqual([]);
  });

  test('Tab만으로 상단 바 → 왼쪽 메뉴 → 본문 차례로 돈다', async ({ page }) => {
    await start(page, 1440);
    await page.locator('body').click({ position: { x: 1, y: 1 } });
    const order: string[] = [];
    for (let i = 0; i < 60; i++) {
      await page.keyboard.press('Tab');
      const region = await page.evaluate(() => {
        const el = document.activeElement;
        if (!el || el === document.body) return 'none';
        if (el.closest('.shell-topbar')) return 'top';
        if (el.closest('[data-shell-region="menu"]')) return 'menu';
        if (el.closest('#main')) return 'main';
        return 'other';
      });
      if (order[order.length - 1] !== region) order.push(region);
    }
    const first = (name: string) => order.indexOf(name);
    expect(first('top')).toBeGreaterThanOrEqual(0);
    expect(first('menu')).toBeGreaterThan(first('top'));
    expect(first('main')).toBeGreaterThan(first('menu'));
  });

  test('작은 창은 Esc로 닫히고 초점이 연 단추로 돌아온다 — 내 계정 메뉴 · 도움말 · 프로젝트 바꾸기', async ({
    page,
  }) => {
    await start(page, 1440);
    for (const name of ['소개 · 도움말', /내 계정 메뉴/, /프로젝트 (고르기|바꾸기)/]) {
      const opener = page.getByRole('button', { name });
      await opener.focus();
      await page.keyboard.press('Enter');
      await expect(opener).toHaveAttribute('aria-expanded', 'true');
      await page.keyboard.press('Escape');
      await expect(opener).toHaveAttribute('aria-expanded', 'false');
      await expect(opener).toBeFocused();
    }
  });
});
