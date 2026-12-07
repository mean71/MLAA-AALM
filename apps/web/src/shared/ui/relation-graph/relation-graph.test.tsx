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
    marks: i % 2 ? { start: 'bar', end: 'fork', dashed: true } : undefined,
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
      notation={({ id, color }) => (
        <>
          <marker id={id('bar')}>
            <path d="M0,0 L0,10" stroke={color} />
          </marker>
          <marker id={id('fork')}>
            <path d="M0,5 L10,0 M0,5 L10,10" stroke={color} />
          </marker>
        </>
      )}
      selected={null}
      onSelect={() => undefined}
    />,
  );
  console.info(`그리기(jsdom) 상자 64 · 선 300: ${(performance.now() - started).toFixed(0)}ms`);
  expect(screen.getAllByRole('button', { pressed: false })).toHaveLength(64);
  expect(screen.getByRole('button', { name: /상자 0 — 표 · ↑ 기록/ })).toBeTruthy();
  const lines = document.querySelectorAll('polyline');
  expect(lines).toHaveLength(300);
  // 표기는 쓰는 화면이 준 표지 — 선이 그 이름을 부르고, 표지가 그림 안에 있다
  const byNumber = (n: number) =>
    [...lines].find((l) => l.parentElement?.textContent === String(n))!;
  const end = byNumber(2).getAttribute('marker-end')!;
  expect(end).toMatch(/^url\(#rg-.+-fork\)$/);
  expect(document.getElementById(end.slice(5, -1))).not.toBeNull();
  expect(byNumber(2).getAttribute('marker-start')).toMatch(/-bar\)$/);
  expect(byNumber(2).getAttribute('stroke-dasharray')).toBe('6 4');
  expect(byNumber(1).getAttribute('marker-end')).toMatch(/-arrow\)$/);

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

test('그리는 수 — 상자 70 · 173 그리기(jsdom — 실제 브라우저 아님)', () => {
  const rows: string[] = [];
  for (const [n, m] of [
    [70, 160],
    [173, 387],
  ] as const) {
    const { nodes, edges } = big(n, m);
    const started = performance.now();
    const view = render(
      <RelationGraph
        title={`그림 ${n}`}
        nodes={nodes}
        edges={edges}
        bands={bands}
        wrap={8}
        selected={null}
        onSelect={() => undefined}
      />,
    );
    rows.push(`그리기(jsdom) 상자 ${n} · 선 ${m}: ${(performance.now() - started).toFixed(0)}ms`);
    expect(view.container.querySelectorAll('[data-graph-node]')).toHaveLength(n);
    view.unmount();
  }
  console.info(rows.join('\n'));
});
