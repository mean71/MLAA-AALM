import { describe, expect, test } from 'vitest';

import type { ErdBox, ErdLine, RelationRecord } from './data-design';
import { scopeToOpenAreas } from './erd-scope';

const box = (id: string, band: string, outside = false): ErdBox => ({
  id,
  key: id,
  label: `테이블 ${id}`,
  kind: '테이블',
  band,
  tone: outside ? 'external' : 'plain',
});
const line = (id: string, from: string, to: string, number: number): ErdLine => ({
  id,
  from,
  to,
  number,
  marks: { start: 'one', end: 'many', dashed: false },
  relation: { id } as RelationRecord,
});

describe('연 영역만 그리기', () => {
  const graph = {
    boxes: [box('a', '판매'), box('b', '판매'), box('p', '계정', true), box('c', '배송', true)],
    lines: [
      line('r1', 'a', 'b', 1),
      line('r2', 'p', 'a', 2),
      line('r3', 'b', 'c', 3),
      line('r4', 'b', 'c', 4),
    ],
  };

  test('영역 밖 상자는 빼고 안쪽 선만 남긴다', () => {
    const drawn = scopeToOpenAreas(graph);
    expect(drawn.boxes.map((b) => b.id)).toEqual(['a', 'b']);
    expect(drawn.lines.map((l) => l.id)).toEqual(['r1']);
    expect(drawn.folded).toBe(3);
  });

  test('영역 밖과 이어진 상자 아래 「→ 영역 이름」 — 이어진 영역마다 한 줄', () => {
    const drawn = scopeToOpenAreas(graph);
    expect(drawn.boxes.find((b) => b.id === 'a')?.tags).toEqual(['→ 계정']);
    expect(drawn.boxes.find((b) => b.id === 'b')?.tags).toEqual(['→ 배송']);
  });
});
