import { describe, expect, it } from 'vitest';

import type { ColumnRecord, TableRecord } from './data-design';
import {
  approvedNow,
  chunk,
  planFill,
  planPairs,
  schemaDiffers,
  untypedColumns,
} from './db-values';
import { parseDdl } from './ddl';
import { compareSchema } from './schema-compare';

const DDL = `
CREATE TABLE app.account (
  id uuid NOT NULL,
  email varchar(200) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE app.orders (id bigint NOT NULL, account_id uuid NOT NULL, memo text DEFAULT 'x');
CREATE TABLE app.audit_log (id bigint NOT NULL, actor uuid NOT NULL, at timestamptz NOT NULL);
`;
const db = parseDdl(DDL);

const table = (
  id: string,
  values: Record<string, unknown>,
  extra: Partial<TableRecord> = {},
): TableRecord =>
  ({
    id,
    no: `TBL-${id}`,
    title: id,
    version: 3,
    state: '초안',
    field_values: { 'tbl.lname': id, 'tbl.type': '기본', 'tbl.view': '둘 다', ...values },
    ...extra,
  }) as TableRecord;

const column = (
  id: string,
  tableId: string,
  values: Record<string, unknown>,
  extra: Partial<ColumnRecord> = {},
): ColumnRecord =>
  ({
    id,
    no: id,
    version: 2,
    state: '초안',
    field_values: {
      'col.table': tableId,
      'col.lname': id,
      'col.notnull': true,
      'col.pii': false,
      'col.enc': false,
      'col.view': '둘 다',
      ...values,
    },
    ...extra,
  }) as ColumnRecord;

describe('추정 짝을 설계에 적기', () => {
  // 물리 이름이 없는 설계 테이블 둘 — 컬럼 이름이 겹쳐 추정 짝이 된다
  const tables = [
    table('acc', { 'tbl.subject': '계정' }),
    table('ord', { 'tbl.pname': 'old_orders', 'tbl.schema': 'app' }),
    table('aud', { 'tbl.schema': 'audit' }),
  ];
  const columns = [
    column('a1', 'acc', { 'col.pname': 'id' }),
    column('a2', 'acc', { 'col.pname': 'email' }),
    column('o1', 'ord', { 'col.pname': 'id' }),
    column('o2', 'ord', { 'col.pname': 'account_id' }),
    column('u1', 'aud', { 'col.pname': 'actor' }),
    column('u2', 'aud', { 'col.pname': 'at' }),
  ];
  const result = compareSchema(tables, columns, db);
  const rows = result.rows.filter((r) => r.pairing === '추정 짝');

  it('물리 이름과 빈 스키마만 바꾸고 값 묶음의 나머지 칸은 그대로 보낸다', () => {
    const plan = planPairs(
      rows.filter((r) => r.designId === 'acc'),
      tables,
      db,
    );
    expect(plan).toMatchObject({ kind: '짝', tables: 1, approved: 0, renames: [] });
    expect(plan.batches).toEqual([
      [
        {
          op: '고치기',
          client_key: 'pair:acc',
          record_id: 'acc',
          base_version: 3,
          field_values: {
            'tbl.lname': 'acc',
            'tbl.type': '기본',
            'tbl.view': '둘 다',
            'tbl.subject': '계정',
            'tbl.pname': 'account',
            'tbl.schema': 'app',
          },
        },
      ],
    ]);
    expect(plan.batches[0]![0]).not.toHaveProperty('title');
  });

  it('설계 스키마가 차 있으면 스키마는 그대로 두고, 다른 물리 이름은 옛 이름 → 새 이름으로 센다', () => {
    const plan = planPairs(
      rows.filter((r) => r.designId === 'ord'),
      tables,
      db,
    );
    expect(plan.renames).toEqual([{ from: 'old_orders', to: 'orders' }]);
    expect(plan.batches[0]![0]!.field_values).toMatchObject({
      'tbl.pname': 'orders',
      'tbl.schema': 'app',
    });
  });

  it('설계 스키마가 DB와 다르면 적어도 짝이 되지 않으므로 고를 수 없고 묶음에서 빠진다', () => {
    const aud = rows.find((r) => r.designId === 'aud')!;
    expect(aud.dbKey).toBe('app.audit_log');
    expect(
      schemaDiffers(
        tables[2],
        db.tables.find((t) => t.key === aud.dbKey),
      ),
    ).toBe(true);
    expect(planPairs([aud], tables, db).batches).toEqual([]);
  });

  it('승인본은 묶음에 넣지 않고 수만 센다 — 승인 뒤 고침은 넣는다', () => {
    const approved = tables.map((t) =>
      t.id === 'acc' ? { ...t, approved_version: 3, state: '승인' } : t,
    );
    const plan = planPairs(rows, approved, db);
    expect(plan).toMatchObject({ tables: 1, approved: 1, approvedTables: ['acc'] });
    expect(plan.batches.flat().map((i) => i.record_id)).toEqual(['ord']);
    expect(approvedNow({ ...tables[1]!, approved_version: 2 })).toBe(false);
  });
});

describe('형 미정 칸을 DB 값으로 채우기', () => {
  const tables = [table('acc', { 'tbl.pname': 'account', 'tbl.schema': 'app' }), table('ord', {})];
  const columns = [
    column('a1', 'acc', { 'col.pname': 'id' }),
    column('a2', 'acc', { 'col.pname': 'email', 'col.ptype': 'text', 'col.len': '80' }),
    column('a3', 'acc', {
      'col.pname': 'created_at',
      'col.default': 'clock_timestamp()',
      'col.range': '과거',
    }),
    // 추정 짝 테이블의 컬럼 — 세지 않는다
    column('o1', 'ord', { 'col.pname': 'id' }),
    column('o2', 'ord', { 'col.pname': 'account_id' }),
  ];
  const result = compareSchema(tables, columns, db);

  it('이름 짝 테이블에서 형이 빈 컬럼만 센다', () => {
    expect(untypedColumns(result, columns, db).map((c) => c.record.id)).toEqual(['a1', 'a3']);
  });

  it('값이 있는 칸은 바꾸지 않는다 — 빈 형만 채우고, 기본값은 설계가 비었을 때만', () => {
    const plan = planFill(result, columns, db);
    expect(plan).toMatchObject({ kind: '채우기', columns: 2, types: 2, defaults: 0, approved: 0 });
    const [a1, a3] = plan.batches.flat();
    expect(a1).toEqual({
      op: '고치기',
      client_key: 'fill:a1',
      record_id: 'a1',
      base_version: 2,
      field_values: { ...columns[0]!.field_values, 'col.ptype': 'uuid' },
    });
    // 설계 기본값(clock_timestamp())은 DB(now())와 달라도 그대로 — 다름은 표에서 사람이 본다
    expect(a3!.field_values).toEqual({
      ...columns[2]!.field_values,
      'col.ptype': 'timestamp with time zone',
    });
    // 값이 있는 컬럼(a2)은 묶음에 없다
    expect(plan.batches.flat().some((i) => i.record_id === 'a2')).toBe(false);
  });

  it('설계 기본값이 비고 DB에 있으면 기본값도 채운다 · 길이와 필수(NOT NULL)는 쓰지 않는다', () => {
    const bare = [column('a3', 'acc', { 'col.pname': 'created_at', 'col.notnull': false })];
    const plan = planFill(compareSchema(tables, bare, db), bare, db);
    expect(plan.defaults).toBe(1);
    const values = plan.batches[0]![0]!.field_values!;
    expect(values).toMatchObject({
      'col.ptype': 'timestamp with time zone',
      'col.default': 'now()',
    });
    expect(values).not.toHaveProperty('col.len');
    expect(values['col.notnull']).toBe(false);
  });

  it('승인본 컬럼은 빼고 센다', () => {
    const approved = columns.map((c) =>
      c.id === 'a1' ? { ...c, approved_version: 2, state: '승인' } : c,
    );
    const plan = planFill(compareSchema(tables, approved, db), approved, db);
    expect(plan).toMatchObject({ columns: 1, approved: 1, approvedTables: ['acc'] });
    expect(plan.batches.flat().map((i) => i.record_id)).toEqual(['a3']);
  });
});

describe('묶음 나누기', () => {
  it('500건씩 나눈다', () => {
    const items = Array.from({ length: 1201 }, (_, i) => ({
      op: '고치기' as const,
      client_key: `k${i}`,
      record_id: `r${i}`,
      base_version: 1,
      field_values: {},
    }));
    expect(chunk(items).map((b) => b.length)).toEqual([500, 500, 201]);
  });
});
