import { expect, test } from 'vitest';
import { shellLayout } from './shell-layout';
const widths = [320, 760, 761, 1023, 1024, 1439, 1440, 1920];
const expected = [
  [320, 320, 320, 320, 320, 320],
  [760, 760, 760, 760, 760, 760],
  [713, 505, 713, 505, 713, 505],
  [975, 767, 975, 767, 975, 767],
  [976, 768, 640, 768, 640, 768],
  [1391, 1183, 1031, 823, 695, 847],
  [1392, 1184, 1032, 824, 696, 848],
  [1872, 1664, 1512, 1304, 1176, 968],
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
