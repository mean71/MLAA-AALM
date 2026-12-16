import type { ErdBox, ErdLine } from './data-design';

/** 그림에 놓는 상자 — 꼬리표가 붙을 수 있다 */
export type ScopedBox = ErdBox & { tags?: string[] };

/**
 * 연 영역만 그리기 — 연 주제 영역의 테이블만 상자로 두고, 영역 밖 테이블과의 관계는 선 대신 이어진 상자 아래 꼬리표 「→ 영역 이름」으로 적는다
 * (부모 · 자식 어느 쪽이든 이어진 영역마다 한 줄, 영역 이름 차례).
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
  const reached = new Map<string, Set<string>>();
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
    const [own, other] = childIn
      ? [line.to, line.from]
      : parentIn
        ? [line.from, line.to]
        : ['', ''];
    const area = byId.get(other)?.band;
    if (!own || !area) continue;
    const set = reached.get(own) ?? new Set<string>();
    set.add(area);
    reached.set(own, set);
  }
  const boxes: ScopedBox[] = graph.boxes
    .filter((box) => inside.has(box.id))
    .map((box) => {
      const areas = [...(reached.get(box.id) ?? [])].sort((a, b) => a.localeCompare(b, 'ko'));
      return areas.length ? { ...box, tags: areas.map((area) => `→ ${area}`) } : box;
    });
  return { boxes, lines, folded };
}
