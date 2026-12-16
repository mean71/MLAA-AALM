/**
 * DB 값을 설계에 적기 — 대조 결과에서 일괄 쓰기 묶음을 짠다. 순수 함수.
 *  - 짝 적기: 고른 추정 짝 줄의 설계 테이블 물리 이름을 DB 테이블 이름으로(설계 스키마가 비었으면 스키마도)
 *  - 채우기: 이름 짝 테이블에서 이름이 맞은 컬럼 가운데 설계 물리 형이 빈 것을 DB 형으로(기본값도 빈 때만)
 * 값이 이미 있는 칸은 바꾸지 않는다. 고치기는 그 기록의 지금 값 묶음 전체에 바꿀 칸만 바꿔 보낸다(빠뜨린 칸은 지워지므로).
 * 승인본(지금 버전이 승인)은 묶음에 넣지 않는다 — 일괄 쓰기가 승인본이 하나라도 들면 요청 전부를 거절한다.
 */
import type { ColumnRecord, DesignRecord, TableRecord } from './data-design';
import type { DbSchema, DbTable } from './ddl';
import { BATCH_LIMIT, type BatchItem } from './import';
import type { CompareResult, TableRow } from './schema-compare';

/** 지금 버전이 승인본인가 — 그 위에 초안이 있으면(승인 뒤 고침) 고칠 수 있다 */
export const approvedNow = (record: DesignRecord<unknown>) =>
  record.approved_version != null && record.approved_version === record.version;

const blank = (v: unknown) => v === undefined || v === null || String(v).trim() === '';

/** 설계 스키마가 차 있고 DB 스키마와 다르면 — 이름만 적어서는 이름 짝이 되지 않는다 */
export function schemaDiffers(table: TableRecord | undefined, db: DbTable | undefined): boolean {
  const schema = table?.field_values?.['tbl.schema'];
  return Boolean(db && !blank(schema) && String(schema).trim().toLowerCase() !== db.schema);
}

/** 그 기록의 지금 값 묶음 전체에 바꿀 칸만 바꾼 고치기 한 건(제목 · 설명은 보내지 않아 그대로) */
function edit(
  prefix: string,
  record: DesignRecord<unknown>,
  changes: Record<string, unknown>,
): BatchItem {
  return {
    op: '고치기',
    client_key: `${prefix}:${record.id}`,
    record_id: record.id,
    base_version: record.version,
    field_values: { ...((record.field_values as Record<string, unknown>) ?? {}), ...changes },
  };
}

/** 500건씩 나눈다 */
export function chunk(items: readonly BatchItem[], limit = BATCH_LIMIT): BatchItem[][] {
  const out: BatchItem[][] = [];
  for (let i = 0; i < items.length; i += limit) out.push(items.slice(i, i + limit));
  return out;
}

export interface WritePlan {
  kind: '짝' | '채우기';
  batches: BatchItem[][];
  /** 적을 테이블 · 컬럼 기록 수(승인본 뺌) */
  tables: number;
  columns: number;
  /** 승인본이라 뺀 기록 수 */
  approved: number;
  /** 승인본이 속한 설계 테이블 ID(겹침 없음) — 그 테이블 상세에서 변경 요청으로 바꾼다 */
  approvedTables: string[];
  /** 짝 적기에서 설계에 다른 물리 이름이 있던 것 — 「옛 이름 → 새 이름」 */
  renames: { from: string; to: string }[];
  /** 채우기에서 형 칸 · 기본값 칸 수 */
  types: number;
  defaults: number;
}

const empty = (kind: WritePlan['kind']): WritePlan => ({
  kind,
  batches: [],
  tables: 0,
  columns: 0,
  approved: 0,
  approvedTables: [],
  renames: [],
  types: 0,
  defaults: 0,
});

/** 짝 적기 — 고른 줄 가운데 추정 짝이고 스키마가 어긋나지 않은 것만 */
export function planPairs(
  rows: readonly TableRow[],
  tables: readonly TableRecord[],
  db: DbSchema,
): WritePlan {
  const plan = empty('짝');
  const items: BatchItem[] = [];
  for (const row of rows) {
    if (row.pairing !== '추정 짝' || !row.designId || !row.dbKey) continue;
    const table = tables.find((t) => t.id === row.designId);
    const target = db.tables.find((t) => t.key === row.dbKey);
    if (!table || !target || schemaDiffers(table, target)) continue;
    if (approvedNow(table)) {
      plan.approved += 1;
      if (!plan.approvedTables.includes(table.id)) plan.approvedTables.push(table.id);
      continue;
    }
    const changes: Record<string, unknown> = { 'tbl.pname': target.name };
    if (blank(table.field_values?.['tbl.schema'])) changes['tbl.schema'] = target.schema;
    const old = table.field_values?.['tbl.pname'];
    if (!blank(old) && String(old) !== target.name)
      plan.renames.push({ from: String(old), to: target.name });
    items.push(edit('pair', table, changes));
  }
  plan.tables = items.length;
  plan.batches = chunk(items);
  return plan;
}

/** 형 미정 컬럼 — 이름 짝 테이블에서 이름이 맞은 컬럼 가운데 설계 물리 형이 빈 것(추정 짝은 세지 않는다) */
export function untypedColumns(
  result: CompareResult,
  columns: readonly ColumnRecord[],
  db: DbSchema,
): { record: ColumnRecord; type: string; default?: string }[] {
  const byId = new Map(columns.map((c) => [c.id, c]));
  const out: { record: ColumnRecord; type: string; default?: string }[] = [];
  for (const row of result.rows) {
    if (row.pairing !== '이름 짝' || !row.dbKey) continue;
    const target = db.tables.find((t) => t.key === row.dbKey);
    if (!target) continue;
    for (const diff of row.columns) {
      if (!diff.designId || diff.verdict === '설계에만' || diff.verdict === 'DB에만') continue;
      const record = byId.get(diff.designId);
      const hit = target.columns.find((c) => c.name === diff.name);
      if (!record || !hit || !blank(record.field_values?.['col.ptype'])) continue;
      out.push({
        record,
        type: hit.type,
        ...(hit.default !== undefined ? { default: hit.default } : {}),
      });
    }
  }
  return out;
}

/** 채우기 — 형 미정 컬럼의 빈 형 칸을 DB 형으로, 기본값이 비고 DB에 있으면 기본값도. 길이 · 필수(NOT NULL)는 쓰지 않는다 */
export function planFill(
  result: CompareResult,
  columns: readonly ColumnRecord[],
  db: DbSchema,
): WritePlan {
  const plan = empty('채우기');
  const items: BatchItem[] = [];
  for (const target of untypedColumns(result, columns, db)) {
    if (approvedNow(target.record)) {
      plan.approved += 1;
      const owner = String(target.record.field_values?.['col.table'] ?? '');
      if (owner && !plan.approvedTables.includes(owner)) plan.approvedTables.push(owner);
      continue;
    }
    const changes: Record<string, unknown> = { 'col.ptype': target.type.slice(0, 200) };
    plan.types += 1;
    if (blank(target.record.field_values?.['col.default']) && !blank(target.default)) {
      changes['col.default'] = target.default!.slice(0, 500);
      plan.defaults += 1;
    }
    items.push(edit('fill', target.record, changes));
  }
  plan.columns = items.length;
  plan.batches = chunk(items);
  return plan;
}
