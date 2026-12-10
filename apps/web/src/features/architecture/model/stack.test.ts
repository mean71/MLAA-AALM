import { expect, test } from 'vitest';

import type { ArchitectureElement } from '../../../shared/api/generated/types.gen';
import { stackOf } from './stack';

const el = (id: string, kind: ArchitectureElement['kind'], extra: object = {}) =>
  ({
    id,
    no: 'AEL-' + id,
    title: '요소' + id,
    kind,
    phase: '현행',
    version: 1,
    approved: false,
    ...extra,
  }) as ArchitectureElement;

test('앱마다 카드, 딸린 요소와 기술이 빈 것을 센다', () => {
  const result = stackOf([
    el('1', '컨테이너', { tech: 'Spring Boot' }),
    el('2', '컨테이너'),
    el('3', '공유 코드', { parent_id: '1' }),
    el('4', '배포 노드', { env: '운영' }),
    el('5', '배포 노드', { parent_id: '4', tech: 'ECS' }),
  ]);
  expect(result.cards.map((c) => c.app.element.id)).toEqual(['1', '2']);
  expect(result.cards[0]!.parts.map((p) => p.element.id)).toEqual(['3']);
  expect(result.nodes.map((n) => [n.element.id, n.depth])).toEqual([
    ['4', 0],
    ['5', 1],
  ]);
  expect(result.total).toBe(5);
  expect(result.missing).toBe(3);
});

test('놓인 곳이 돌고 돌아도 한 번씩만 나온다', () => {
  const result = stackOf([
    el('a', '배포 노드', { parent_id: 'b' }),
    el('b', '배포 노드', { parent_id: 'a' }),
  ]);
  expect(result.nodes.map((n) => n.element.id).sort()).toEqual(['a', 'b']);
});
