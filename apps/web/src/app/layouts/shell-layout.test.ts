import { expect, test } from 'vitest';
import { menuWidthRange, shellLayout } from './shell-layout';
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
for (const [i, width] of widths.entries())
  test('폭 ' + width + '의 패널·메뉴 여섯 조합', () => {
    for (const count of [0, 1, 2])
      for (const [j, menu] of (width < 761
        ? (['hidden', 'drawer'] as const)
        : (['rail', 'open'] as const)
      ).entries()) {
        const result = shellLayout({
          width,
          menu,
          side: count === 2,
          agent: count > 0,
          agentWidth: 360,
        });
        expect(result.content).toBe(expected[i][count * 2 + j]);
        expect(
          result.nav +
            result.content +
            (result.side.mode === 'docked' ? result.side.width : 0) +
            (result.agent.mode === 'docked' ? result.agent.width : 0),
        ).toBe(width);
      }
  });
test('표시 폭만 줄이고 선호 폭·최소·접힘을 구분한다', () => {
  const get = (width: number, agentWidth = 480, collapsed = false) =>
    shellLayout({ width, menu: 'rail', side: true, agent: true, agentWidth, collapsed });
  expect([get(1439).agent.width, get(1440).agent.width, get(1920).agent.width]).toEqual([
    415, 416, 480,
  ]);
  expect(get(1328).side.width).toBe(320);
  expect(get(1328).agent.width).toBe(320);
  expect(get(1920, 300).agent.width).toBe(320);
  expect(get(1920, 480, true).agent.width).toBe(60);
  expect(get(760).agent.width).toBe(760);
  expect(get(761).agent.mode).toBe('overlay');
});

test('펼친 메뉴는 기본 208이고 정한 너비는 하한 · 상한 · 화면 폭으로 줄어든다', () => {
  const nav = (width: number, menuWidth?: number) =>
    shellLayout({ width, menu: 'open', side: false, agent: false, agentWidth: 360, menuWidth }).nav;
  expect(nav(1440)).toBe(208);
  expect(nav(1440, 160)).toBe(160);
  expect(nav(1440, 256)).toBe(256);
  expect(nav(1440, 100)).toBe(160);
  expect(nav(1440, 900)).toBe(256);
  // 본문 최소 폭(640)을 지킨다 — 상한은 하한 아래로 내려가지 않는다
  expect(nav(861, 256)).toBe(221);
  expect(nav(761, 256)).toBe(160);
  expect(menuWidthRange(1440)).toEqual({ min: 160, max: 256, initial: 208 });
  expect(menuWidthRange(700).max).toBe(160);
});

test('아이콘 줄 · 서랍에서는 정한 너비를 쓰지 않는다', () => {
  const input = { width: 1440, side: false, agent: false, agentWidth: 360, menuWidth: 240 };
  expect(shellLayout({ ...input, menu: 'rail' }).nav).toBe(48);
  expect(shellLayout({ ...input, menu: 'drawer', width: 375 }).nav).toBe(0);
});
