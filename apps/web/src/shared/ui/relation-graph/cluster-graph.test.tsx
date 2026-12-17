import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, test } from 'vitest';

import type { GraphEdge, GraphNode } from './layout';
import { LOOSE_TITLE, RelationGraph, type GraphCluster } from './relation-graph';

const node = (id: string, band: string): GraphNode => ({
  id,
  label: `상자 ${id}`,
  kind: '표',
  band,
});

/** 무리 둘 — 허브 하나(자식 열둘), 무리를 넘는 선 하나, 선 없는 상자 하나 */
function sample() {
  const nodes: GraphNode[] = [node('hub', 'A')];
  const edges: GraphEdge[] = [];
  for (let k = 1; k <= 12; k++) {
    nodes.push(node(`c${k}`, k <= 6 ? 'A' : 'B'));
    edges.push({ id: `h${k}`, from: 'hub', to: `c${k}`, number: k });
  }
  nodes.push(node('lone', 'A'));
  edges.push({ id: 'n1', from: 'c1', to: 'c2', number: 13 });
  edges.push({ id: 'x1', from: 'c3', to: 'c8', number: 14 });
  return { nodes, edges };
}

const groups = [
  { id: 'A', label: '영역 가' },
  { id: 'B', label: '영역 나' },
];

function draw(cluster: GraphCluster, extra: Partial<Parameters<typeof RelationGraph>[0]> = {}) {
  const { nodes, edges } = sample();
  return render(
    <RelationGraph
      title="관계"
      nodes={nodes}
      edges={edges}
      selected={null}
      onSelect={() => {}}
      cluster={cluster}
      {...extra}
    />,
  );
}

describe('RelationGraph — 무리 배치', () => {
  test('무리 틀 머리에 이름 · 상자 수, 선 없는 상자 칸 머리', () => {
    const { container } = draw({ groups });
    const heads = [...container.querySelectorAll('svg text')].map((t) => t.textContent);
    expect(heads).toContain('영역 가 · 8');
    expect(heads).toContain('영역 나 · 6');
    expect(heads).toContain(LOOSE_TITLE);
  });

  test('허브 선은 그리지 않고 상자에 꼬리표 한 줄씩', () => {
    draw({ groups });
    const box = screen.getByRole('button', { name: /상자 c1 —/ });
    expect(box.textContent).toContain('↑ 상자 hub');
    expect(box.getAttribute('aria-label')).toContain('↑ 상자 hub');
  });

  test('선을 다 이으면 「선 잇는 중」이 사라지고, 배선 못 한 선이 없으면 그 단추도 없다', async () => {
    draw({ groups });
    await waitFor(() => expect(screen.queryByText(/선 잇는 중/)).toBeNull());
    expect(screen.queryByRole('button', { name: /배선 못 한 선/ })).toBeNull();
  });

  test('본문 — 쓰는 화면이 머리 아래 칸을 그린다', () => {
    draw({ groups }, { renderBody: (n) => <span data-testid={`body-${n.id}`}>본문 {n.id}</span> });
    expect(screen.getByTestId('body-c1').textContent).toBe('본문 c1');
  });

  test('전체 보기 칩 — 무리를 넘는 선 대신 「↔ 이웃 영역 n」, 누르면 두 무리를 연다', () => {
    let opened: [string, string] | null = null;
    draw({ groups, policy: { across: 'chip' }, onOpenGroups: (ids) => (opened = ids) });
    const chip = screen.getAllByRole('button', { name: '↔ 영역 나 1' })[0];
    fireEvent.click(chip);
    expect(opened).toEqual(['A', 'B']);
  });

  test('상자 크기 — 쓰는 화면이 넘긴 크기로 놓는다', () => {
    draw({ groups, size: () => ({ w: 200, h: 90 }) });
    const box = screen.getByRole('button', { name: /상자 lone —/ });
    expect(box.style.width).toBe('200px');
    expect(box.style.height).toBe('90px');
  });
});
