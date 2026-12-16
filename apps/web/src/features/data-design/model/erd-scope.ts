import type { ErdBox, ErdLine } from './data-design';

/** 그림에 놓는 상자 — 꼬리표가 붙을 수 있다 */
export type ScopedBox = ErdBox & { tags?: string[] };

/**
 * 연 영역만 그리기 — 연 주제 영역의 테이블만 상자로 두고, 영역 밖 테이블과의 관계는 선 대신 상자 꼬리표로 접는다.
 * - 영역 밖 부모: 자식 상자에 「↑ 부모 이름 · 그 영역」 한 줄씩(부모 차례)
 * - 영역 밖 자식: 부모 상자에 「↓ 그 영역 자식 n」 영역마다 한 줄
 * 관계 목록 · 고른 테이블 패널은 원래 그림 자료(이웃 포함)를 그대로 쓴다 — 여기서는 그림에 놓을 것만 고른다
 */
export function scopeToOpenAreas(graph: { boxes: readonly ErdBox[]; lines: readonly ErdLine[] }): {
  boxes: ScopedBox[];
  lines: ErdLine[];
  /** 꼬리표로 접은 관계 수 */
  folded: number;
} {
  const byId = new Map(graph.boxes.map((box) => [box.id, box]));
  const inside = new Set(graph.boxes.filter((box) => box.tone !== 'external').map((box) => box.id));
  const parents = new Map<string, string[]>();
  const children = new Map<string, Map<string, number>>();
  const lines: ErdLine[] = [];
  let folded = 0;
  for (const line of graph.lines) {
    const parentIn = inside.has(line.from);
    const childIn = inside.has(line.to);
    if (parentIn && childIn) {
      lines.push(line);
      continue;
    }
    folded += 1;
    if (childIn) {
      const parent = byId.get(line.from);
      if (!parent) continue;
      const text = `↑ ${parent.label} · ${parent.band}`;
      const list = parents.get(line.to) ?? [];
      if (!list.includes(text)) list.push(text);
      parents.set(line.to, list);
    } else if (parentIn) {
      const child = byId.get(line.to);
      if (!child) continue;
      const counts = children.get(line.from) ?? new Map<string, number>();
      counts.set(child.band, (counts.get(child.band) ?? 0) + 1);
      children.set(line.from, counts);
    }
  }
  const boxes: ScopedBox[] = graph.boxes
    .filter((box) => inside.has(box.id))
    .map((box) => {
      const tags = [
        ...(parents.get(box.id) ?? []),
        ...[...(children.get(box.id) ?? new Map<string, number>())]
          .sort((a, b) => a[0].localeCompare(b[0], 'ko'))
          .map(([band, count]) => `↓ ${band} 자식 ${count}`),
      ];
      return tags.length ? { ...box, tags } : box;
    });
  return { boxes, lines, folded };
}
