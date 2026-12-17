import { describe, expect, test } from 'vitest';
import type { ColumnRecord, RelationRecord, TableRecord } from './data-design';
import { erdChecks, ruleSummary } from './erd-checks';

const table = (id: string, view: '둘 다' | '논리만' | '물리만' = '둘 다') =>
  ({ id, no: id, field_values: { 'tbl.lname': id, 'tbl.view': view } }) as unknown as TableRecord;
const column = (id: string, t: string, more: Record<string, unknown> = {}, key_role?: string) =>
  ({
    id,
    no: id,
    ...(key_role ? { key_role } : {}),
    field_values: {
      'col.table': t,
      'col.lname': id,
      'col.view': '둘 다',
      'col.notnull': true,
      ...more,
    },
  }) as unknown as ColumnRecord;
const relation = (id: string, parent: string, child: string, pairs?: [string, string][]) =>
  ({
    id,
    no: id,
    field_values: { 'trl.parent': parent, 'trl.child': child, 'trl.ident': false },
    ...(pairs
      ? {
          column_pairs: pairs.map(([p, c], order) => ({
            order,
            parent_column: p,
            child_column: c,
          })),
        }
      : {}),
  }) as unknown as RelationRecord;

const tables = [table('a'), table('b'), table('c', '논리만')];
const columns = [
  column('a.id', 'a', { 'col.ldomain': '식별자', 'col.ptype': 'uuid' }, 'PK'),
  column('b.id', 'b', { 'col.ldomain': '식별자', 'col.ptype': 'uuid' }, 'PK'),
  column('b.a', 'b', { 'col.ldomain': '식별자', 'col.ptype': 'text' }, 'FK'),
  column('b.x', 'b', { 'col.ldomain': '식별자', 'col.ptype': 'uuid' }, 'FK'),
];
const relations = [relation('r1', 'a', 'b', [['a.id', 'b.a']]), relation('r2', 'b', 'c', [])];

describe('설계 규칙 걸림 · 차이', () => {
  const checks = erdChecks({ scope: new Set(['a', 'b', 'c']), tables, columns, relations });
  const hit = (name: string) => checks.rules.find((r) => r.name === name)?.tables;

  test('외래 키 없는 관계 = 짝이 빈 관계, 관계 없는 외래 키 = 짝에 없는 FK 컬럼의 테이블', () => {
    expect([...checks.noKeyLines]).toEqual(['r2']);
    expect([...checks.looseKeyTables]).toEqual(['b']);
  });

  test('규칙 — 기본 키 없음 · 물리 테이블이 없는 엔티티 · 타입 다름', () => {
    expect([...hit('기본 키가 없는 테이블')!]).toEqual(['c']);
    expect([...hit('물리 테이블이 없는 엔티티')!]).toEqual(['c']);
    expect([...hit('외래 키와 부모 키의 타입이 다름')!]).toEqual(['b']);
    expect(hit('관계가 없는 엔티티')!.size).toBe(0);
  });

  test('응답에 없는 칸이 드는 규칙은 셀 수 없음 — 0으로 세지 않음', () => {
    expect(hit('인덱스가 받쳐 주지 않는 외래 키')).toBeNull();
    const none = erdChecks({ scope: new Set(['a']), tables, columns: undefined, relations });
    expect(none.rules.find((r) => r.name === '기본 키가 없는 테이블')?.tables).toBeNull();
  });

  test('외래 키 없는 선은 그린 선만 센다 — 한쪽이 영역 밖인 관계(꼬리표)는 빼고', () => {
    const open = erdChecks({ scope: new Set(['b']), tables, columns, relations });
    expect(open.noKeyLines.size).toBe(0);
  });

  test('짝 칸이 없는 응답은 외래 키 없는 선으로 세지 않음', () => {
    const old = erdChecks({
      scope: new Set(['a', 'b']),
      tables,
      columns,
      relations: [relation('r9', 'a', 'b')],
    });
    expect(old.noKeyLines.size).toBe(0);
  });

  test('머리 한 줄', () => {
    expect(ruleSummary(checks)).toMatch(/^\d+ \/ 11 설계 규칙에 걸림 · 외래 키 없는 선 1$/);
    expect(ruleSummary({ rules: [], noKeyLines: new Set(), looseKeyTables: new Set() })).toBe(
      '설계 규칙에 걸린 것 없음',
    );
  });
});
