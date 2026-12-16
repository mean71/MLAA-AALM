import { describe, expect, it } from 'vitest';

import type { ColumnRecord, TableRecord } from './data-design';
import { normalizeType, parseDdl, splitStatements } from './ddl';
import { nameFromComment, planImport, uuid7 } from './import';
import { fillPhysicalNames } from './physical-names';
import { compareSchema } from './schema-compare';

const DDL = `
CREATE SCHEMA IF NOT EXISTS app;
-- 계정 — 주석은 걷는다; 쌍반점도
CREATE TABLE app.account (
    id uuid NOT NULL,
    email varchar(200) NOT NULL CHECK (char_length(email) > 3),
    nick text DEFAULT 'a;b',
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT pk_account PRIMARY KEY (id)
);
COMMENT ON TABLE app.account IS '계정 [T-04]';
COMMENT ON COLUMN app.account.email IS '메일 [C-020]';
CREATE TABLE app.orders (
    id bigserial PRIMARY KEY,
    account_id uuid NOT NULL REFERENCES app.account (id) ON DELETE CASCADE,
    memo text
);
CREATE FUNCTION app.f() RETURNS void AS $$ BEGIN PERFORM 1; END; $$ LANGUAGE plpgsql;
ALTER TABLE app.orders ADD COLUMN total numeric(12,2), ALTER COLUMN memo SET NOT NULL;
ALTER TABLE app.orders DROP COLUMN memo;
ALTER TABLE app.account RENAME COLUMN nick TO nickname;
CREATE TABLE app.gone (id int);
DROP TABLE IF EXISTS app.gone;
CREATE INDEX ix ON app.orders (account_id);
`;

describe('DDL 읽개', () => {
  it('주석 · 따옴표 · 달러 따옴표 안의 쌍반점으로 나누지 않는다', () => {
    const parts = splitStatements("select 'a;b'; -- c;d\nselect $$ x; y $$; /* e; */ select 1");
    expect(parts).toEqual(["select 'a;b'", 'select $$ x; y $$', 'select 1']);
  });

  it('형 이름을 pg_dump 꼴로 맞춘다', () => {
    expect(normalizeType('VARCHAR( 200 )')).toBe('character varying(200)');
    expect(normalizeType('timestamptz')).toBe('timestamp with time zone');
    expect(normalizeType('int4')).toBe('integer');
    expect(normalizeType('numeric(12, 2)')).toBe('numeric(12,2)');
  });

  it('만들기 · 고치기 · 지우기 · 설명을 차례대로 얹어 지금 구조를 낸다', () => {
    const schema = parseDdl(DDL);
    expect(schema.problems).toEqual([]);
    expect(schema.tables.map((t) => t.key)).toEqual(['app.account', 'app.orders']);
    const account = schema.tables[0]!;
    expect(account.comment).toBe('계정 [T-04]');
    expect(account.primaryKey).toEqual(['id']);
    expect(account.columns.map((c) => c.name)).toEqual(['id', 'email', 'nickname', 'created_at']);
    expect(account.columns[1]).toMatchObject({
      type: 'character varying(200)',
      notNull: true,
      comment: '메일 [C-020]',
    });
    expect(account.columns[2]!.default).toBe("'a;b'");
    expect(account.columns[3]!.default).toBe('now()');
    const orders = schema.tables[1]!;
    expect(orders.columns.map((c) => `${c.name}:${c.type}:${c.notNull}`)).toEqual([
      'id:bigint:true',
      'account_id:uuid:true',
      'total:numeric(12,2):false',
    ]);
    expect(orders.foreignKeys).toEqual([
      { columns: ['account_id'], refTable: 'app.account', refColumns: ['id'], onDelete: 'cascade' },
    ]);
  });

  it('바깥에 붙인 제약을 더하고 이름으로 뺀다', () => {
    const schema = parseDdl(`
      CREATE TABLE t (a int, b int);
      ALTER TABLE ONLY t ADD CONSTRAINT t_pk PRIMARY KEY (a);
      ALTER TABLE t ADD CONSTRAINT t_fk FOREIGN KEY (b) REFERENCES t (a);
      ALTER TABLE t DROP CONSTRAINT t_fk;
    `);
    expect(schema.tables[0]).toMatchObject({ key: 'public.t', primaryKey: ['a'], foreignKeys: [] });
  });
});

const table = (id: string, pname?: string, schema?: string): TableRecord =>
  ({
    id,
    no: `TBL-${id}`,
    title: id,
    version: 1,
    state: '초안',
    field_values: {
      'tbl.lname': id,
      ...(pname ? { 'tbl.pname': pname } : {}),
      ...(schema ? { 'tbl.schema': schema } : {}),
    },
  }) as TableRecord;

const column = (id: string, tableId: string, values: Record<string, unknown>): ColumnRecord =>
  ({
    id,
    no: id,
    version: 1,
    state: '초안',
    field_values: { 'col.table': tableId, ...values },
  }) as ColumnRecord;

describe('설계 ↔ DB 대조', () => {
  const db = parseDdl(DDL);

  it('물리 이름으로 짝짓고 컬럼마다 형 · 필수(NOT NULL) · 외래 키를 견준다', () => {
    const tables = [table('acc', 'account', 'app'), table('ord', 'orders')];
    const columns = [
      column('c1', 'acc', {
        'col.pname': 'id',
        'col.ptype': 'uuid',
        'col.notnull': true,
        'col.order': 1,
      }),
      column('c2', 'acc', {
        'col.pname': 'email',
        'col.ptype': 'varchar',
        'col.len': '200',
        'col.notnull': true,
      }),
      column('c3', 'acc', { 'col.pname': 'nickname', 'col.ptype': 'text', 'col.notnull': false }),
      column('c4', 'acc', {
        'col.pname': 'created_at',
        'col.ptype': 'timestamptz',
        'col.notnull': true,
      }),
      column('o1', 'ord', { 'col.pname': 'id', 'col.ptype': 'bigint', 'col.notnull': true }),
      column('o2', 'ord', {
        'col.pname': 'account_id',
        'col.ptype': 'uuid',
        'col.notnull': false,
        'col.fk': 'c1',
      }),
      column('o3', 'ord', { 'col.lname': '쿠폰' }),
    ];
    const result = compareSchema(tables, columns, db);
    const acc = result.rows.find((r) => r.designId === 'acc')!;
    expect(acc).toMatchObject({ verdict: '같음', pairing: '이름 짝', dbKey: 'app.account' });
    const ord = result.rows.find((r) => r.designId === 'ord')!;
    expect(ord.verdict).toBe('정의가 다름');
    expect(ord.columns.find((c) => c.name === 'account_id')!.diffs).toEqual([
      '필수(NOT NULL): 설계 아니오 · DB 예',
    ]);
    expect(ord.columns.find((c) => c.name === '쿠폰')).toMatchObject({
      verdict: '설계에만',
      diffs: ['물리 이름 미정'],
    });
    expect(ord.columns.find((c) => c.name === 'total')).toMatchObject({ verdict: 'DB에만' });
    expect(result.counts).toMatchObject({
      같음: 1,
      '정의가 다름': 1,
      설계에만: 0,
      DB에만: 0,
      '이름 짝': 2,
    });
  });

  it('설계에 물리 형이 비어 있으면 다름이 아니라 적어 두기만 한다', () => {
    const result = compareSchema(
      [table('acc', 'account', 'app')],
      [column('c1', 'acc', { 'col.pname': 'id', 'col.notnull': true })],
      db,
    );
    expect(result.rows[0]!.columns[0]).toMatchObject({
      verdict: '같음',
      diffs: [],
      notes: ['형 미정(DB uuid)'],
    });
  });

  it('이름이 없으면 컬럼 이름이 절반 이상 겹치는 DB 테이블을 추정 짝으로, 나머지는 짝 없음', () => {
    const tables = [table('acc'), table('etc')];
    const columns = [
      column('c1', 'acc', { 'col.pname': 'id' }),
      column('c2', 'acc', { 'col.pname': 'email' }),
      column('c3', 'acc', { 'col.pname': 'phone' }),
    ];
    const result = compareSchema(tables, columns, db);
    expect(result.rows.find((r) => r.designId === 'acc')).toMatchObject({
      pairing: '추정 짝',
      dbKey: 'app.account',
      overlap: '2/3',
    });
    expect(result.rows.find((r) => r.designId === 'etc')).toMatchObject({
      verdict: '설계에만',
      pairing: '짝 없음',
      diffs: ['물리 이름 미정'],
    });
    expect(result.rows.find((r) => r.dbKey === 'app.orders')).toMatchObject({
      verdict: 'DB에만',
      pairing: '짝 없음',
    });
    expect(result.counts['짝 없음']).toBe(2);
  });
});

describe('초안으로 가져오기', () => {
  it('DB에만 있는 테이블을 테이블 · 컬럼 초안으로, 외래 키는 만든 뒤 고치기로 잇는다', () => {
    let n = 0;
    const plan = planImport(parseDdl(DDL).tables, [], () => `id-${++n}`);
    expect(plan).toMatchObject({ tables: 2, columns: 7, unlinked: [] });
    const items = plan.creates.flat();
    expect(items[0]).toMatchObject({
      kind: '테이블',
      title: '계정',
      field_values: {
        'tbl.pname': 'account',
        'tbl.schema': 'app',
        'tbl.type': '기본',
        'tbl.view': '둘 다',
      },
    });
    expect(items[2]).toMatchObject({
      kind: '컬럼',
      title: '메일',
      field_values: {
        'col.table': 'id-1',
        'col.order': 2,
        'col.pname': 'email',
        'col.ptype': 'character varying(200)',
        'col.notnull': true,
      },
    });
    // 서버의 일괄 쓰기가 칸 고치기에도 값 묶음을 요구하므로 — 만든 값 묶음 그대로에 참조 컬럼만 더해 고친다
    const created = items.find((item) => item.record_id === 'id-8');
    expect(plan.links.flat()).toEqual([
      {
        op: '고치기',
        client_key: 'fk:app.orders.account_id',
        record_id: 'id-8',
        base_version: 1,
        title: created?.title,
        field_values: { ...created?.field_values, 'col.fk': 'id-2' },
      },
    ]);
  });

  it('묶음 하나는 500건을 넘지 않고, 테이블과 그 컬럼은 같은 묶음에', () => {
    const wide = Array.from({ length: 3 }, (_, i) => ({
      key: `public.t${i}`,
      schema: 'public',
      name: `t${i}`,
      columns: Array.from({ length: 200 }, (_, j) => ({
        name: `c${j}`,
        type: 'text',
        notNull: false,
      })),
      primaryKey: [],
      uniques: [],
      foreignKeys: [],
    }));
    const plan = planImport(wide, []);
    expect(plan.creates.map((b) => b.length)).toEqual([402, 201]);
  });

  it('설명 글의 꺾쇠 표지를 떼어 이름으로 쓴다', () => {
    expect(nameFromComment('조직 ID [C-001]', 'id')).toBe('조직 ID');
    expect(nameFromComment(undefined, 'id')).toBe('id');
  });

  it('새 기록 ID는 v7 꼴', () => {
    expect(uuid7(0, () => new Uint8Array(16))).toBe('00000000-0000-7000-8000-000000000000');
  });
});

describe('물리 이름 채우기', () => {
  const records = [
    { key: 'TBL:A', kind: '테이블', fields: { 'tbl.lname': '계정' } },
    { key: 'TBL:B', kind: '테이블', fields: { 'tbl.lname': '주문', 'tbl.pname': 'old_orders' } },
    { key: 'COL:A:mail', kind: '컬럼', fields: { 'col.table': '@key:TBL:A' } },
    { key: 'COL:B:mail', kind: '컬럼', fields: { 'col.table': '@key:TBL:B' } },
  ];

  it('표지 표로 테이블 · 컬럼 물리 이름을 넣고, 있는 이름은 덮지 않고, 원본은 그대로 둔다', () => {
    const { records: out, counts } = fillPhysicalNames(records, parseDdl(DDL), {
      tables: { 'T-04': 'TBL:A' },
      columns: { 'C-020': ['COL:B:mail', 'COL:A:mail'], 'C-999': ['없는 열쇠'] },
    });
    expect(out[0]!.fields).toMatchObject({ 'tbl.pname': 'account', 'tbl.schema': 'app' });
    expect(out[2]!.fields['col.pname']).toBe('email');
    expect(out[3]!.fields['col.pname']).toBeUndefined();
    expect(out[1]!.fields['tbl.pname']).toBe('old_orders');
    expect(records[0]!.fields).not.toHaveProperty('tbl.pname');
    expect(counts).toEqual({ tables: 1, columns: 1, unknownTags: 0, conflicts: 0 });
  });

  it('테이블 표지가 없으면 표가 준 컬럼 모두에, 표에 없는 표지는 센다', () => {
    const { counts } = fillPhysicalNames(records, parseDdl(DDL), {
      tables: {},
      columns: { 'C-020': ['COL:A:mail', 'COL:B:mail'] },
    });
    expect(counts).toEqual({ tables: 0, columns: 2, unknownTags: 1, conflicts: 0 });
  });
});
