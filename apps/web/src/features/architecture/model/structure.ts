import type {
  ArchitectureStructureElement,
  ArchitectureStructureRelation,
} from '../../../shared/api/generated/types.gen';

export type Element = ArchitectureStructureElement;
export type Relation = ArchitectureStructureRelation;

/** 패키지 구조 나무의 한 줄 */
export type TreeRow = {
  element: Element;
  depth: number;
  /** 코드 뿌리 아래로 폴더 이름을 이어 계산한 경로 — 코드 뿌리가 없으면 빈 값 */
  path: string;
  hasChildren: boolean;
};

const byNo = (a: Element, b: Element) => a.no.localeCompare(b.no, 'ko', { numeric: true });

/**
 * 패키지 구조 나무 — 고른 뿌리(컨테이너 · 공유 코드) 아래를 부모를 따라 편다.
 * 경로는 적지 않고 뿌리의 코드 뿌리에 아래 요소의 폴더 이름(없으면 이름)을 이어 계산한다. 도는 부모는 한 번만 지난다.
 */
export function treeOf(elements: readonly Element[], rootId: string): TreeRow[] {
  const byId = new Map(elements.map((element) => [element.id, element]));
  const root = byId.get(rootId);
  if (!root) return [];
  const rows: TreeRow[] = [];
  const seen = new Set<string>();
  const walk = (element: Element, depth: number, path: string) => {
    if (seen.has(element.id)) return;
    seen.add(element.id);
    const children = elements
      .filter((child) => child.parent_id === element.id && child.kind !== '규칙 틀')
      .sort(byNo);
    rows.push({ element, depth, path, hasChildren: children.length > 0 });
    for (const child of children) {
      const step = child.folder ?? child.title;
      walk(child, depth + 1, path ? `${path}/${step}` : '');
    }
  };
  walk(root, 0, root.code_root ?? '');
  return rows;
}

/** 접은 줄 아래와 깊이를 넘는 줄을 뺀다 */
export function visibleRows(
  rows: readonly TreeRow[],
  folded: ReadonlySet<string>,
  maxDepth: number,
): TreeRow[] {
  const shown: TreeRow[] = [];
  let hiddenBelow = Number.POSITIVE_INFINITY;
  for (const row of rows) {
    if (row.depth > hiddenBelow) continue;
    hiddenBelow = Number.POSITIVE_INFINITY;
    if (row.depth > maxDepth) continue;
    shown.push(row);
    if (folded.has(row.element.id)) hiddenBelow = row.depth;
  }
  return shown;
}

export type Cell = '됨' | '같은 모듈 안만' | '안 됨';

/** 계층 허용 행렬 — 행 = 출발 계층, 열 = 도착 계층. 허용 의존이 있으면 「됨」, 범위가 「같은 모듈 안만」이면 그대로 */
export function layerMatrix(
  elements: readonly Element[],
  relations: readonly Relation[],
): { layers: Element[]; cell: (from: string, to: string) => Cell } {
  const layers = elements.filter((element) => element.kind === '계층').sort(byNo);
  const allowed = new Map<string, Cell>();
  for (const relation of relations) {
    const key = relation.from_id + '>' + relation.to_id;
    const value: Cell = relation.scope === '같은 모듈 안만' ? '같은 모듈 안만' : '됨';
    if (allowed.get(key) !== '됨') allowed.set(key, value);
  }
  return { layers, cell: (from, to) => allowed.get(from + '>' + to) ?? '안 됨' };
}

/** 규칙을 벗어난 요소(예외 종류가 적힌 것) */
export function exceptionsOf(rows: readonly TreeRow[]): TreeRow[] {
  return rows.filter((row) => !!row.element.exc_kind);
}
