import { describe, expect, it } from 'vitest';

import type { ColumnRecord, RelationRecord, TableRecord } from './data-design';
import {
  areaRows,
  bigTables,
  entityTypeParts,
  hubEntities,
  reflectRows,
  unbackedForeignKeys,
} from './overview';

const table = (id: string, subject: string, view = '둘 다'): TableRecord =>
  ({
    id,
    no: 'TBL-' + id,
    title: id,
    version: 1,
    state: '초안',
    field_values: { 'tbl.lname': id, 'tbl.subject': subject, 'tbl.view': view },
  }) as TableRecord;
const column = (id: string, owner: string, pii = false, view = '둘 다'): ColumnRecord =>
  ({
    id,
    no: 'COL-' + id,
    title: id,
    version: 1,
    state: '초안',
    field_values: { 'col.table': owner, 'col.pii': pii, 'col.view': view },
  }) as ColumnRecord;
const relation = (id: string, parent: string, child: string, paired = false): RelationRecord =>
  ({
    id,
    no: 'TRL-' + id,
    title: id,
    version: 1,
    state: '초안',
    field_values: { 'trl.parent': parent, 'trl.child': child },
    ...(paired ? { column_pairs: [{ order: 1, parent_column: 'p', child_column: 'c' }] } : {}),
  }) as RelationRecord;

const TABLES = [
  table('a', '계정'),
  table('b', '계정'),
  table('c', '계정', '논리만'),
  table('d', '주문'),
  table('e', '주문', '물리만'),
  table('f', ''),
];
const COLUMNS = [
  column('a1', 'a', true),
  column('a2', 'a'),
  column('a3', 'a', false, '물리만'),
  column('b1', 'b'),
  column('d1', 'd', true),
];
const RELATIONS = [
  relation('r1', 'a', 'b', true),
  relation('r2', 'a', 'd'),
  relation('r3', 'a', 'a'),
  relation('r4', 'd', 'e', true),
];

describe('[0048 5-33] 현황 — 주제 영역 · 허브 · 큰 테이블 · 논리 ↔ 물리', () => {
  it('주제 영역마다 엔티티(물리만 뺌) · 속성(물리만 뺌) · 테이블(논리만 뺌) · 안쪽 관계 · 다른 영역과 · 개인정보, 엔티티 많은 순', () => {
    const rows = areaRows(TABLES, COLUMNS, RELATIONS);
    expect(rows.map((row) => row.name)).toEqual(['계정', '주문', '주제 영역 없음']);
    expect(rows[0]).toEqual({
      name: '계정',
      entities: 3,
      attributes: 3,
      tables: 2,
      inner: 2,
      cross: 1,
      pii: 1,
    });
    expect(rows[1]).toMatchObject({ entities: 1, tables: 2, inner: 1, cross: 1, pii: 1 });
  });

  it('허브 엔티티는 자식 관계(자기 참조 뺌)가 많은 순, 큰 테이블은 컬럼(논리만 뺌)이 많은 순', () => {
    expect(hubEntities(TABLES, RELATIONS).map((row) => [row.table.id, row.children])).toEqual([
      ['a', 2],
      ['d', 1],
    ]);
    expect(bigTables(TABLES, COLUMNS).map((row) => [row.table.id, row.columns])).toEqual([
      ['a', 3],
      ['b', 1],
      ['d', 1],
    ]);
  });

  it('논리 ↔ 물리 — 엔티티 → 테이블(만들지 않기로 = 논리만) · 관계 → 외래 키(컬럼 짝) · 불변식 → 강제 위치', () => {
    expect(reflectRows(TABLES, RELATIONS, { total: 5, noPlace: 2 })).toEqual([
      { label: '엔티티 → 테이블', value: 4, total: 5, skipped: 1 },
      { label: '관계 → 외래 키', value: 2, total: 4 },
      { label: '불변식 → 강제 위치', value: 3, total: 5 },
    ]);
  });
});

describe('[0048] 현황 — 엔티티 유형 띠', () => {
  it('엔티티(「물리만」이 아닌 것)만 유형 차례로 세고, 적지 않은 것은 「유형 없음」으로 끝에 둔다', () => {
    const table = (id: string, values: Record<string, string>) =>
      ({ id, no: id, title: id, version: 1, state: '초안', field_values: values }) as never;
    expect(
      entityTypeParts([
        table('a', { 'tbl.type': '행위' }),
        table('b', { 'tbl.type': '기본' }),
        table('c', { 'tbl.type': '기본', 'tbl.view': '물리만' }),
        table('d', {}),
        table('e', { 'tbl.type': '행위', 'tbl.view': '논리만' }),
      ]),
    ).toEqual([
      { name: '기본', count: 1 },
      { name: '행위', count: 2 },
      { name: '유형 없음', count: 1 },
    ]);
  });
});

describe('[0048] 현황 점검 — 인덱스가 받쳐 주지 않는 외래 키', () => {
  it('외래 키 컬럼이 인덱스 · 기본 키 · 유일 키의 첫 컬럼이면 받침, 둘째 이하이거나 CHECK면 걸림, 논리만은 세지 않음', () => {
    const column = (id: string, values: Record<string, unknown>) =>
      ({ id, no: id, title: id, version: 1, state: '초안', field_values: values }) as never;
    const hits = unbackedForeignKeys(
      [
        column('a', { 'col.fk': 'p1' }),
        column('b', { 'col.fk': 'p2' }),
        column('c', { 'col.fk': 'p3' }),
        column('d', { 'col.fk': 'p4' }),
        column('e', { 'col.fk': 'p5', 'col.view': '논리만' }),
        column('f', {}),
      ],
      [{ field_values: { idxc_lines: [{ 'idc.col': 'a' }, { 'idc.col': 'b' }] } }],
      [
        { field_values: { 'tcn.kind': '유일 키', tcnc_lines: [{ 'tcc.col': 'c' }] } },
        { field_values: { 'tcn.kind': 'CHECK', tcnc_lines: [{ 'tcc.col': 'd' }] } },
      ],
    );
    expect(hits.map((hit: { id: string }) => hit.id)).toEqual(['b', 'd']);
  });
});
