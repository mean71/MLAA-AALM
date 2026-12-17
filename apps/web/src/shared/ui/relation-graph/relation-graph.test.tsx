import { fireEvent, render, screen } from '@testing-library/react';
import { expect, test } from 'vitest';

import type { GraphBand, GraphEdge, GraphNode } from './layout';
import { NAME_NEAR, placeShortLabels, RelationGraph, SHORT_MAX } from './relation-graph';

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
  const lines = document.querySelectorAll('[data-graph-edge]');
  expect(lines).toHaveLength(300);
  // 표기는 쓰는 화면이 준 표지 — 선이 그 이름을 부르고, 표지가 그림 안에 있다
  const byNumber = (n: number) =>
    [...lines].find((l) => l.parentElement?.textContent === String(n))!;
  const end = byNumber(2).getAttribute('marker-end')!;
  expect(end).toMatch(/^url\(#rg-.+-fork\)$/);
  expect(document.getElementById(end.slice(5, -1))).not.toBeNull();
  expect(byNumber(2).getAttribute('marker-start')).toMatch(/-bar\)$/);
  expect(byNumber(2).getAttribute('stroke-dasharray')).toBe('5 4');
  expect(byNumber(1).getAttribute('marker-end')).toMatch(/-arrow\)$/);

  const box = screen.getByRole('button', { name: /상자 1 — 표/ });
  fireEvent.keyDown(box, { key: '+' });
  expect(screen.getByText('110%')).toBeTruthy();
  fireEvent.keyDown(box, { key: '-' });
  fireEvent.keyDown(box, { key: '-' });
  expect(screen.getByText('90%')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '원래 크기로' }));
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
  fireEvent.click(screen.getByRole('button', { name: '크게' }));
  fireEvent.click(screen.getByRole('button', { name: '작게' }));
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

test('처음 열 때 화면에 맞춤으로 열고(맞춤 단추 눌림), 사람이 바꾼 배율은 지키며, 내용이 바뀌면 다시 맞춘다', () => {
  const width = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth');
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
    configurable: true,
    get: () => 900,
  });
  try {
    const wide = big(24, 10);
    const props = { title: '넓은 그림', bands, selected: null, onSelect: () => undefined };
    const view = render(<RelationGraph {...props} nodes={wide.nodes} edges={wide.edges} />);
    const fitButton = screen.getByRole('button', { name: '맞춤' });
    expect(fitButton.getAttribute('aria-pressed')).toBe('true');
    const opened = Number(
      screen.getByText(/^\d+%$/, { selector: 'span' }).textContent!.replace('%', ''),
    );
    expect(opened).toBeLessThan(100);
    fireEvent.click(screen.getByRole('button', { name: '크게' }));
    expect(fitButton.getAttribute('aria-pressed')).toBe('false');
    view.rerender(<RelationGraph {...props} nodes={[...wide.nodes]} edges={wide.edges} />);
    expect(screen.getByText(`${opened + 10}%`, { selector: 'span' })).toBeTruthy();
    const small = big(3, 1);
    view.rerender(<RelationGraph {...props} nodes={small.nodes} edges={small.edges} />);
    expect(screen.getByText('100%', { selector: 'span' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '맞춤' }).getAttribute('aria-pressed')).toBe('true');
  } finally {
    if (width) Object.defineProperty(HTMLElement.prototype, 'clientWidth', width);
    else delete (HTMLElement.prototype as { clientWidth?: number }).clientWidth;
  }
});

test('선 위 짧은 글은 배율 90% 이상 · 선이 적을 때만 번호 옆에', () => {
  const { nodes, edges } = big(6, 3);
  const labelled = edges.map((e) => ({ ...e, short: 'HTTPS 443' }));
  render(
    <RelationGraph
      title="짧은 글"
      nodes={nodes}
      edges={labelled}
      bands={bands}
      selected={null}
      onSelect={() => undefined}
    />,
  );
  // 자기 선 가까이 자리가 있는 이름만(여기서는 셋 중 둘) — 나머지는 마우스 올림 · 고름 때
  const shown = screen.getAllByText('HTTPS 443');
  expect(shown.length).toBeGreaterThan(0);
  expect(shown.length).toBeLessThanOrEqual(3);
  fireEvent.click(screen.getByRole('button', { name: '작게' }));
  fireEvent.click(screen.getByRole('button', { name: '작게' }));
  expect(screen.queryAllByText('HTTPS 443')).toHaveLength(0);
});

test('선 위 이름은 상자 · 알약 · 다른 이름과 겹치지 않는 자리에만 — 못 두면 빼고, 12자 넘으면 줄임', () => {
  const boxes = [{ x: 100, y: 90, w: 80, h: 40 }];
  const spots = placeShortLabels(
    [
      { id: 'a', number: 1, short: '조직이 구성원을 둔다', at: [50, 50] },
      { id: 'b', number: 2, short: '겹치는 이름', at: [52, 52] },
      { id: 'c', number: 3, short: '상자 위', at: [120, 110] },
    ],
    boxes,
  );
  expect(spots.has('a')).toBe(true);
  expect(spots.has('c')).toBe(false);
  const a = spots.get('a')!;
  const b = spots.get('b');
  if (b)
    expect(b.x + b.w <= a.x || a.x + a.w <= b.x || b.y + b.h <= a.y || a.y + a.h <= b.y).toBe(true);
  expect(SHORT_MAX).toBe(12);
});

test('선 위 이름은 자기 선 가까이(가운데가 24px 안)일 때만 — 세로 선 옆에 가로 이름을 띄우지 않음', () => {
  const spots = placeShortLabels(
    [
      {
        id: 'h',
        number: 1,
        short: '가로 선의 이름입니다',
        at: [100, 50],
        points: [
          [0, 50],
          [300, 50],
        ],
      },
      {
        id: 'v',
        number: 2,
        short: '세로 선의 이름입니다',
        at: [400, 200],
        points: [
          [400, 0],
          [400, 400],
        ],
      },
    ],
    [],
  );
  expect(NAME_NEAR).toBe(24);
  expect(spots.has('h')).toBe(true);
  expect(spots.has('v')).toBe(false);
});
