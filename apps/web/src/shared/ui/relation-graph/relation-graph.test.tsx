import { fireEvent, render, screen } from '@testing-library/react';
import { expect, test } from 'vitest';

import type { GraphBand, GraphEdge, GraphNode } from './layout';
import { RelationGraph } from './relation-graph';

const bands: GraphBand[] = [0, 1, 2, 3].map((g) => ({ id: 'g' + g, label: '묶음 ' + g }));

function big(n: number, m: number) {
  const nodes: GraphNode[] = Array.from({ length: n }, (_, i) => ({
    id: 'n' + i,
    label: '상자 ' + i,
    kind: '표',
    band: 'g' + (i % 4),
    ...(i === 0 ? { tags: ['↑ 기록'] } : {}),
  }));
  const edges: GraphEdge[] = Array.from({ length: m }, (_, i) => ({
    id: 'e' + i,
    from: 'n' + (i % n),
    to: 'n' + ((i * 7 + 3) % n),
    number: i + 1,
    ends: i % 2 ? { from: 'one', to: 'many', optional: true, dashed: true } : undefined,
  }));
  return { nodes, edges };
}

test('상자 64 · 선 300을 그리고, + · - · 0 키와 단추로 배율을 바꾼다', () => {
  const { nodes, edges } = big(64, 300);
  const started = performance.now();
  render(
    <RelationGraph
      title="큰 그림"
      nodes={nodes}
      edges={edges}
      bands={bands}
      wrap={8}
      selected={null}
      onSelect={() => undefined}
    />,
  );
  console.info(`그리기(jsdom) 상자 64 · 선 300: ${(performance.now() - started).toFixed(0)}ms`);
  expect(screen.getAllByRole('button', { pressed: false })).toHaveLength(64);
  expect(screen.getByRole('button', { name: /상자 0 — 표 · ↑ 기록/ })).toBeTruthy();
  const lines = document.querySelectorAll('polyline');
  expect(lines).toHaveLength(300);
  expect(lines[1].getAttribute('marker-end')).toBe('url(#relation-graph-many-opt)');
  expect(lines[1].getAttribute('marker-start')).toBe('url(#relation-graph-one)');
  expect(lines[1].getAttribute('stroke-dasharray')).toBe('6 4');
  expect(lines[0].getAttribute('marker-end')).toBe('url(#relation-graph-arrow)');

  const box = screen.getByRole('button', { name: /상자 1 — 표/ });
  fireEvent.keyDown(box, { key: '+' });
  expect(screen.getByText('110%')).toBeTruthy();
  fireEvent.keyDown(box, { key: '-' });
  fireEvent.keyDown(box, { key: '-' });
  expect(screen.getByText('90%')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '100%' }));
  expect(screen.getByText('100%', { selector: 'span' })).toBeTruthy();
  fireEvent.keyDown(box, { key: '0' });
  expect(screen.getByRole('status').textContent).toMatch(/^배율 \d+%$/);
});

test('배율을 쓰는 화면이 쥐면 그 값을 따르고 바뀐 값을 알린다(0.25 ~ 2.5)', () => {
  const { nodes, edges } = big(8, 4);
  const seen: number[] = [];
  render(
    <RelationGraph
      title="작은 그림"
      nodes={nodes}
      edges={edges}
      bands={bands}
      zoom={2.5}
      onZoom={(v) => seen.push(v)}
      selected={null}
      onSelect={() => undefined}
    />,
  );
  expect(screen.getByText('250%')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '확대' }));
  fireEvent.click(screen.getByRole('button', { name: '축소' }));
  expect(seen).toEqual([2.5, 2.4]);
});
