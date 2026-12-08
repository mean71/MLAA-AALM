/**
 * ② 배치기 — 나무(메뉴 구조도 등). 순수 함수 — 같은 자료 = 같은 배치(형제는 정렬 열쇠 차례).
 *
 * 깊이마다 한 줄(위 → 아래), 잎은 왼쪽부터 차례로, 부모는 자식들의 가운데. 접은 갈래는 그 상자 하나만 두고 꼬리표 「접은 갈래 +n」.
 * 선은 부모 아래 변 → 가운데 높이에서 꺾음 → 자식 위 변
 */
import {
  sortNodes,
  type GraphLayout,
  type GraphNode,
  type PlacedEdge,
  type PlacedNode,
} from './layout';

const PAD = 16;

export interface TreeOptions {
  boxWidth?: number;
  boxHeight?: number;
  /** 형제 사이 */
  gap?: number;
  /** 깊이 사이 */
  lane?: number;
  /** 접은 갈래(그 아래를 숨길 상자 id) */
  collapsed?: ReadonlySet<string>;
}

/**
 * @param parentOf 상자 id → 부모 id(맨 위는 없음 · 모르는 부모도 맨 위로 본다)
 */
export function treeLayout(
  givenNodes: readonly GraphNode[],
  parentOf: ReadonlyMap<string, string | null | undefined>,
  options: TreeOptions = {},
): GraphLayout {
  const w = options.boxWidth ?? 160;
  const h = options.boxHeight ?? 48;
  const gap = options.gap ?? 16;
  const lane = options.lane ?? 48;
  const nodes = sortNodes(givenNodes);
  const ids = new Set(nodes.map((n) => n.id));
  const children = new Map<string, GraphNode[]>();
  const roots: GraphNode[] = [];
  for (const n of nodes) {
    const p = parentOf.get(n.id);
    if (p && ids.has(p) && p !== n.id) children.set(p, [...(children.get(p) ?? []), n]);
    else roots.push(n);
  }
  const below = (id: string, seen = new Set<string>()): number => {
    if (seen.has(id)) return 0;
    seen.add(id);
    return (children.get(id) ?? []).reduce((s, c) => s + 1 + below(c.id, seen), 0);
  };
  const placed: PlacedNode[] = [];
  const edges: PlacedEdge[] = [];
  let cursor = PAD;
  let number = 0;
  const visit = (node: GraphNode, depth: number, path: Set<string>): number => {
    const y = PAD + depth * (h + lane);
    const kids =
      options.collapsed?.has(node.id) || path.has(node.id) ? [] : (children.get(node.id) ?? []);
    let x: number;
    if (!kids.length) {
      x = cursor;
      cursor += w + gap;
    } else {
      const next = new Set(path).add(node.id);
      const xs = kids.map((k) => visit(k, depth + 1, next));
      x = (xs[0] + xs[xs.length - 1]) / 2;
    }
    const hidden = options.collapsed?.has(node.id) ? below(node.id) : 0;
    placed.push({
      ...node,
      ...(hidden ? { tags: [...(node.tags ?? []), `접은 갈래 +${hidden}`] } : {}),
      x,
      y,
      w,
      h,
    });
    for (const k of kids) {
      const child = placed.find((p) => p.id === k.id)!;
      const mid = y + h + lane / 2;
      number += 1;
      edges.push({
        id: `${node.id}>${k.id}`,
        from: node.id,
        to: k.id,
        number,
        points: [
          [x + w / 2, y + h],
          [x + w / 2, mid],
          [child.x + w / 2, mid],
          [child.x + w / 2, child.y],
        ],
        at: [child.x + w / 2, mid],
      });
    }
    return x;
  };
  for (const r of roots) visit(r, 0, new Set());
  return {
    nodes: placed,
    bands: [],
    edges,
    width: Math.max(0, ...placed.map((p) => p.x + p.w + PAD)),
    height: Math.max(0, ...placed.map((p) => p.y + p.h + PAD)),
  };
}
