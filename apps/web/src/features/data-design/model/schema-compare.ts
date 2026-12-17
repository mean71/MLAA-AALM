/**
 * 설계 ↔ 실제 DB 대조 — 순수 함수. 설계의 테이블 · 컬럼(물리 이름 · 물리 형 · 길이 · 필수(NOT NULL) · 기본값 · 참조 컬럼)과
 * DDL을 읽은 구조(ddl.ts)를 견줘 줄마다 가름을 낸다. 저장하지 않는다 — 열 때마다 센다.
 *
 * 짝 맞추기:
 *  - 이름 짝 = 설계 테이블의 물리 이름이 DB 테이블 이름과 같음(스키마가 적혀 있으면 스키마까지)
 *  - 추정 짝 = 이름 짝이 없는 설계 테이블과 DB 테이블 가운데, 설계 컬럼의 물리 이름이 DB 컬럼과 둘 이상 · 절반 이상 겹치는 것(겹침이 큰 것부터 하나씩)
 *  - 짝 없음 = 나머지 — 설계에만 · DB에만
 */
import type { DbColumn, DbSchema, DbTable } from './ddl';
import { normalizeType } from './ddl';
import type { ColumnRecord, TableRecord } from './data-design';

export const VERDICTS = ['같음', '정의가 다름', '설계에만', 'DB에만'] as const;
export type Verdict = (typeof VERDICTS)[number];
export const PAIRINGS = ['이름 짝', '추정 짝', '짝 없음'] as const;
export type Pairing = (typeof PAIRINGS)[number];

export interface ColumnDiff {
  /** 설계 컬럼(없으면 DB에만) */
  designId?: string;
  name: string;
  verdict: Verdict;
  /** 다른 것 — 「형: 설계 text · DB character varying(200)」 꼴 */
  diffs: string[];
  /** 다름은 아니고 설계가 비어 있는 것 — 「형 미정(DB uuid)」 꼴 */
  notes?: string[];
}

export interface TableRow {
  /** 줄 열쇠 — 설계 ID 또는 「db:스키마.테이블」 */
  key: string;
  designId?: string;
  designNo?: string;
  designName?: string;
  dbKey?: string;
  verdict: Verdict;
  pairing: Pairing;
  /** 추정 짝의 근거 — 겹친 컬럼 수 / 설계 컬럼 수 */
  overlap?: string;
  columns: ColumnDiff[];
  /** 테이블 줄의 다른 것 요약 */
  diffs: string[];
}

export interface CompareResult {
  rows: TableRow[];
  counts: Record<Verdict, number> & Record<Pairing, number>;
  columns: Record<Verdict, number>;
}

const lower = (v: unknown) => (typeof v === 'string' ? v.trim().toLowerCase() : '');

/** 설계 컬럼의 물리 형 — 길이가 따로 적혀 있으면 붙인다 */
export function designType(column: ColumnRecord): string {
  const type = column.field_values?.['col.ptype'];
  if (!type) return '';
  const len = column.field_values?.['col.len'];
  return normalizeType(len && !String(type).includes('(') ? `${type}(${len})` : String(type));
}

function sameDefault(a: string, b: string): boolean {
  const n = (s: string) =>
    s
      .toLowerCase()
      .replace(/::[\w\s."]+(\[\])?/g, '')
      .replace(/[()\s]/g, '');
  return n(a) === n(b);
}

/** 설계 컬럼 하나와 DB 컬럼 하나를 견준다 */
function compareColumn(
  column: ColumnRecord,
  db: DbColumn,
  table: DbTable,
  fkTarget: (columnId: string) => { table: string; column: string } | undefined,
): { diffs: string[]; notes: string[] } {
  const diffs: string[] = [];
  const notes: string[] = [];
  const type = designType(column);
  if (type && type !== db.type) diffs.push(`형: 설계 ${type} · DB ${db.type}`);
  if (!type) notes.push(`형 미정(DB ${db.type})`);
  const notNull = column.field_values?.['col.notnull'] === true;
  if (notNull !== db.notNull)
    diffs.push(
      `필수(NOT NULL): 설계 ${notNull ? '예' : '아니오'} · DB ${db.notNull ? '예' : '아니오'}`,
    );
  const def = column.field_values?.['col.default'];
  if (def && (!db.default || !sameDefault(String(def), db.default)))
    diffs.push(`기본값: 설계 ${String(def)} · DB ${db.default ?? '없음'}`);
  const fk = column.field_values?.['col.fk'];
  const dbFk = table.foreignKeys.find((f) => f.columns.length === 1 && f.columns[0] === db.name);
  if (fk) {
    const target = fkTarget(String(fk));
    const dbTarget = dbFk ? `${dbFk.refTable.split('.').pop()}.${dbFk.refColumns[0] ?? ''}` : '';
    const want = target ? `${target.table}.${target.column}` : '';
    if (!dbFk) diffs.push(`외래 키: 설계 ${want || '물리 이름 미정'} · DB 없음`);
    else if (want !== dbTarget)
      diffs.push(`외래 키: 설계 ${want || '물리 이름 미정'} · DB ${dbTarget}`);
  }
  return { diffs, notes };
}

/** 설계와 DB 구조를 견준다 */
export function compareSchema(
  tables: readonly TableRecord[],
  columns: readonly ColumnRecord[],
  db: DbSchema,
): CompareResult {
  const byTable = new Map<string, ColumnRecord[]>();
  for (const column of columns) {
    const id = column.field_values?.['col.table'];
    if (!id) continue;
    byTable.set(String(id), [...(byTable.get(String(id)) ?? []), column]);
  }
  const tableById = new Map(tables.map((t) => [t.id, t]));
  const columnById = new Map(columns.map((c) => [c.id, c]));
  const fkTarget = (columnId: string) => {
    const target = columnById.get(columnId);
    const owner = target && tableById.get(String(target.field_values?.['col.table'] ?? ''));
    const table = lower(owner?.field_values?.['tbl.pname']);
    const column = lower(target?.field_values?.['col.pname']);
    return table && column ? { table, column } : undefined;
  };

  const dbByKey = new Map(db.tables.map((t) => [t.key, t]));
  const dbByName = new Map<string, DbTable[]>();
  for (const t of db.tables) dbByName.set(t.name, [...(dbByName.get(t.name) ?? []), t]);
  const used = new Set<string>();
  const pairs = new Map<string, { db: DbTable; pairing: Pairing; overlap?: string }>();

  for (const table of tables) {
    const name = lower(table.field_values?.['tbl.pname']);
    if (!name) continue;
    const schema = lower(table.field_values?.['tbl.schema']);
    const hit = schema
      ? dbByKey.get(`${schema}.${name}`)
      : dbByName.get(name)?.length === 1
        ? dbByName.get(name)![0]
        : undefined;
    if (hit && !used.has(hit.key)) {
      used.add(hit.key);
      pairs.set(table.id, { db: hit, pairing: '이름 짝' });
    }
  }

  // 추정 짝 — 겹침이 큰 것부터
  const candidates: { table: TableRecord; db: DbTable; hit: number; of: number }[] = [];
  for (const table of tables) {
    if (pairs.has(table.id)) continue;
    const names = new Set(
      (byTable.get(table.id) ?? [])
        .map((c) => lower(c.field_values?.['col.pname']))
        .filter(Boolean),
    );
    if (names.size < 2) continue;
    for (const other of db.tables) {
      if (used.has(other.key)) continue;
      const hit = other.columns.filter((c) => names.has(c.name)).length;
      if (hit >= 2 && hit * 2 >= names.size)
        candidates.push({ table, db: other, hit, of: names.size });
    }
  }
  candidates.sort(
    (a, b) => b.hit / b.of - a.hit / a.of || b.hit - a.hit || a.db.key.localeCompare(b.db.key),
  );
  for (const c of candidates) {
    if (pairs.has(c.table.id) || used.has(c.db.key)) continue;
    used.add(c.db.key);
    pairs.set(c.table.id, { db: c.db, pairing: '추정 짝', overlap: `${c.hit}/${c.of}` });
  }

  const rows: TableRow[] = [];
  const columnCounts: Record<Verdict, number> = {
    같음: 0,
    '정의가 다름': 0,
    설계에만: 0,
    DB에만: 0,
  };
  for (const table of tables) {
    const own = [...(byTable.get(table.id) ?? [])].sort(
      (a, b) => (a.field_values?.['col.order'] ?? 0) - (b.field_values?.['col.order'] ?? 0),
    );
    const pair = pairs.get(table.id);
    const base = {
      key: table.id,
      designId: table.id,
      designNo: table.no,
      designName: table.field_values?.['tbl.lname'] || table.title || '',
    };
    if (!pair) {
      const cols = own.map((c) => ({
        designId: c.id,
        name: lower(c.field_values?.['col.pname']) || String(c.field_values?.['col.lname'] ?? ''),
        verdict: '설계에만' as const,
        diffs: [],
      }));
      for (const c of cols) columnCounts[c.verdict] += 1;
      rows.push({
        ...base,
        verdict: '설계에만',
        pairing: '짝 없음',
        columns: cols,
        diffs: table.field_values?.['tbl.pname']
          ? ['DB에 그 이름의 테이블 없음']
          : ['물리 이름 미정'],
      });
      continue;
    }
    const dbCols = new Map(pair.db.columns.map((c) => [c.name, c]));
    const seen = new Set<string>();
    const cols: ColumnDiff[] = [];
    for (const c of own) {
      const name = lower(c.field_values?.['col.pname']);
      const hit = name ? dbCols.get(name) : undefined;
      if (!hit) {
        cols.push({
          designId: c.id,
          name: name || String(c.field_values?.['col.lname'] ?? ''),
          verdict: '설계에만',
          diffs: [name ? 'DB에 그 이름의 컬럼 없음' : '물리 이름 미정'],
        });
        continue;
      }
      seen.add(hit.name);
      const { diffs, notes } = compareColumn(c, hit, pair.db, fkTarget);
      cols.push({
        designId: c.id,
        name: hit.name,
        verdict: diffs.length ? '정의가 다름' : '같음',
        diffs,
        ...(notes.length ? { notes } : {}),
      });
    }
    for (const c of pair.db.columns)
      if (!seen.has(c.name))
        cols.push({
          name: c.name,
          verdict: 'DB에만',
          diffs: [`DB ${c.type}${c.notNull ? ' · 필수(NOT NULL)' : ''}`],
        });
    for (const c of cols) columnCounts[c.verdict] += 1;
    const off = cols.filter((c) => c.verdict !== '같음');
    const summary = (['정의가 다름', '설계에만', 'DB에만'] as const)
      .map((v) => [v, cols.filter((c) => c.verdict === v).length] as const)
      .filter(([, n]) => n > 0)
      .map(([v, n]) => `컬럼 ${v} ${n}`);
    rows.push({
      ...base,
      dbKey: pair.db.key,
      verdict: off.length ? '정의가 다름' : '같음',
      pairing: pair.pairing,
      ...(pair.overlap ? { overlap: pair.overlap } : {}),
      columns: cols,
      diffs: summary,
    });
  }
  for (const t of db.tables) {
    if (used.has(t.key)) continue;
    rows.push({
      key: `db:${t.key}`,
      dbKey: t.key,
      verdict: 'DB에만',
      pairing: '짝 없음',
      columns: t.columns.map((c) => ({ name: c.name, verdict: 'DB에만', diffs: [`DB ${c.type}`] })),
      diffs: [`컬럼 ${t.columns.length}`],
    });
    columnCounts['DB에만'] += t.columns.length;
  }
  const counts = {
    같음: 0,
    '정의가 다름': 0,
    설계에만: 0,
    DB에만: 0,
    '이름 짝': 0,
    '추정 짝': 0,
    '짝 없음': 0,
  };
  for (const r of rows) {
    counts[r.verdict] += 1;
    counts[r.pairing] += 1;
  }
  return { rows, counts, columns: columnCounts };
}
