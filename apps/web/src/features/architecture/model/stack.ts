import type { ArchitectureElement } from '../../../shared/api/generated/types.gen';

/** 기술 스택 앱별 보기의 한 줄 — 요소 하나와 그 기술 */
export type StackRow = { element: ArchitectureElement; depth: number; empty: boolean };

/** 앱(컨테이너) 카드 — 앱 자신 · 그 아래 요소(공유 코드 따위) */
export type StackCard = { app: StackRow; parts: StackRow[] };

/** 배포 노드 줄(놓인 곳 순서) */
export type StackNode = StackRow;

const blank = (value: string | undefined) => !value || !value.trim();

/**
 * 기술 스택(앱별) — 있는 요소의 「기술」 칸에서 계산한다. 새 연산 · 새 칸이 없다.
 * 앱 = 컨테이너, 그 아래 = 부모가 그 컨테이너인 요소, 배포 노드는 놓인 곳을 따라 들여 쓴다.
 * 기술 칸이 비면 「미정」으로 보인다(empty).
 */
export function stackOf(elements: readonly ArchitectureElement[]): {
  cards: StackCard[];
  nodes: StackNode[];
  total: number;
  missing: number;
} {
  const row = (element: ArchitectureElement, depth: number): StackRow => ({
    element,
    depth,
    empty: blank(element.tech),
  });
  const byNo = (a: ArchitectureElement, b: ArchitectureElement) => a.no.localeCompare(b.no);
  const cards = elements
    .filter((element) => element.kind === '컨테이너')
    .sort(byNo)
    .map((app) => ({
      app: row(app, 0),
      parts: elements
        .filter((element) => element.parent_id === app.id && element.kind !== '컨테이너')
        .sort(byNo)
        .map((element) => row(element, 1)),
    }));
  const nodesOnly = elements.filter((element) => element.kind === '배포 노드');
  const ids = new Set(nodesOnly.map((element) => element.id));
  const nodes: StackNode[] = [];
  const walk = (parent: string | undefined, depth: number, seen: Set<string>) => {
    for (const node of nodesOnly
      .filter((candidate) => (candidate.parent_id ?? undefined) === parent)
      .sort(byNo)) {
      if (seen.has(node.id)) continue;
      seen.add(node.id);
      nodes.push(row(node, depth));
      walk(node.id, depth + 1, seen);
    }
  };
  const seen = new Set<string>();
  // 놓인 곳이 없거나 다른 노드가 아닌 것이 맨 위
  for (const top of nodesOnly
    .filter((node) => !node.parent_id || !ids.has(node.parent_id))
    .sort(byNo)) {
    if (seen.has(top.id)) continue;
    seen.add(top.id);
    nodes.push(row(top, 0));
    walk(top.id, 1, seen);
  }
  // 놓인 곳이 돌고 도는 노드는 위가 없다 — 빠뜨리지 않고 맨 위에 둔다
  for (const node of [...nodesOnly].sort(byNo)) {
    if (seen.has(node.id)) continue;
    seen.add(node.id);
    nodes.push(row(node, 0));
    walk(node.id, 1, seen);
  }
  const all = [...cards.flatMap((card) => [card.app, ...card.parts]), ...nodes];
  return { cards, nodes, total: all.length, missing: all.filter((r) => r.empty).length };
}
