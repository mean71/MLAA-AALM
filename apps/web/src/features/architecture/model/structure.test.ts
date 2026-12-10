import { expect, test } from 'vitest';

import { layerMatrix, treeOf, visibleRows, type Element, type Relation } from './structure';

const el = (id: string, kind: Element['kind'], extra: object = {}) =>
  ({
    id,
    no: 'AEL-' + id,
    title: '요소' + id,
    kind,
    version: 1,
    approved: false,
    ...extra,
  }) as Element;
const elements = [
  el('1', '컨테이너', { code_root: 'apps/api' }),
  el('2', '컴포넌트', { parent_id: '1', folder: 'alm' }),
  el('3', '컴포넌트', { parent_id: '2', folder: 'records' }),
  el('4', '계층'),
  el('5', '계층'),
];

test('경로는 코드 뿌리 아래로 폴더 이름을 이어 계산한다', () => {
  const rows = treeOf(elements, '1');
  expect(rows.map((r) => [r.element.id, r.depth, r.path])).toEqual([
    ['1', 0, 'apps/api'],
    ['2', 1, 'apps/api/alm'],
    ['3', 2, 'apps/api/alm/records'],
  ]);
});

test('접은 줄 아래와 깊이를 넘는 줄은 보이지 않는다', () => {
  const rows = treeOf(elements, '1');
  expect(visibleRows(rows, new Set(['2']), 9).map((r) => r.element.id)).toEqual(['1', '2']);
  expect(visibleRows(rows, new Set(), 1).map((r) => r.element.id)).toEqual(['1', '2']);
});

test('계층 허용 행렬은 허용 의존의 범위를 그대로 낸다', () => {
  const relation = { from_id: '4', to_id: '5', scope: '같은 모듈 안만' } as Relation;
  const matrix = layerMatrix(elements, [relation]);
  expect(matrix.layers).toHaveLength(2);
  expect(matrix.cell('4', '5')).toBe('같은 모듈 안만');
  expect(matrix.cell('5', '4')).toBe('안 됨');
});
