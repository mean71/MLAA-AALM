import { expect, test } from 'vitest';

import { layoutGraph, type GraphNode } from './layout';
import { FRAME_PAD, openScale } from './view';

const nodes: GraphNode[] = Array.from({ length: 14 }, (_, i) => ({
  id: 'n' + i,
  label: '상자 ' + i,
  kind: '컨테이너',
  band: i < 2 ? 'a' : 'b',
}));
const bands = [
  { id: 'a', label: '사람' },
  { id: 'b', label: '컨테이너' },
];

test('틀 폭보다 넓은 배치 — 맞춘 뒤 모든 상자가 틀 안에 든다', () => {
  const layout = layoutGraph(nodes, [], bands, { orientation: 'rows' });
  const frame = { width: 1200, height: 800 };
  expect(layout.width + FRAME_PAD).toBeGreaterThan(frame.width);
  const open = openScale(layout, frame, 0.3);
  expect(open.cut).toBe(false);
  expect(open.scale).toBeLessThan(1);
  for (const p of layout.nodes) {
    expect((p.x + p.w + FRAME_PAD) * open.scale).toBeLessThanOrEqual(frame.width);
    expect((p.y + p.h + FRAME_PAD) * open.scale).toBeLessThanOrEqual(frame.height);
  }
});

test('작은 그림은 키우지 않고 100%로 연다', () => {
  const layout = layoutGraph(nodes.slice(0, 3), [], bands, { orientation: 'rows' });
  expect(openScale(layout, { width: 1600, height: 900 }, 0.6)).toEqual({
    scale: 1,
    fit: 1,
    cut: false,
  });
});

test('맞춘 배율이 읽을 수 있는 최소보다 작으면 최소로 열고 잘린 것이 있음을 알린다', () => {
  const layout = layoutGraph(nodes, [], bands, { orientation: 'rows' });
  const open = openScale(layout, { width: 500, height: 800 }, 0.6);
  expect(open.cut).toBe(true);
  expect(open.scale).toBe(0.6);
  expect(open.fit).toBeLessThan(0.6);
});
