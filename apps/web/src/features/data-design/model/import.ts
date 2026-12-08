/**
 * 정의 들이기 — DB에만 있는 테이블을 설계 초안(테이블 · 컬럼 기록)으로 만드는 일괄 쓰기 묶음을 짠다. 순수 함수.
 * 한 번에 보내는 건 수는 계약의 상한(500) 안. 컬럼이 가리키는 컬럼(외래 키)은 모든 기록을 만든 뒤 고치기(버전 1의 값 묶음 + 가리키는 컬럼)로 잇는다
 * — 서버의 일괄 쓰기가 칸 고치기에도 값 묶음을 요구하므로 통째 고치기로 보낸다.
 * — 묶음이 여럿으로 나뉘어도 가리킬 기록이 먼저 있게.
 */
import type { DbTable } from './ddl';

export const BATCH_LIMIT = 500;

export interface BatchItem {
  op: '만들기' | '고치기';
  client_key: string;
  record_id: string;
  kind?: string;
  title?: string;
  field_values?: Record<string, unknown>;
  base_version?: number;
}

/** 시각이 앞에 든 UUID(v7) — 화면이 새 기록 ID를 정할 때 */
export function uuid7(
  now = Date.now(),
  random: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n)),
): string {
  const bytes = random(16);
  let time = now;
  for (let i = 5; i >= 0; i -= 1) {
    bytes[i] = time & 0xff;
    time = Math.floor(time / 256);
  }
  bytes[6] = (bytes[6]! & 0x0f) | 0x70;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** 설명 글에서 이름으로 쓸 앞 글 — 꺾쇠 표지([…])를 떼고, 없으면 물리 이름 */
export function nameFromComment(comment: string | undefined, fallback: string): string {
  const text = (comment ?? '')
    .replace(/\[[^\]]*\]/g, '')
    .split('\n')[0]!
    .trim();
  return (text || fallback).slice(0, 200);
}

export interface ExistingColumn {
  id: string;
  table: string;
  column: string;
}

export interface ImportPlan {
  /** 만들기 묶음들 — 묶음마다 테이블과 그 컬럼이 함께 */
  creates: BatchItem[][];
  /** 외래 키 잇기 묶음들(고치기) */
  links: BatchItem[][];
  tables: number;
  columns: number;
  /** 잇지 못한 외래 키(여러 컬럼 키 · 가리킬 컬럼이 설계에 없음) */
  unlinked: string[];
}

/**
 * DB 테이블 → 설계 초안. existing = 이미 설계에 있는 컬럼(물리 이름이 있는 것) — 외래 키가 그리로 이어진다.
 */
export function planImport(
  tables: readonly DbTable[],
  existing: readonly ExistingColumn[],
  newId: () => string = () => uuid7(),
): ImportPlan {
  const columnIds = new Map<string, string>();
  for (const c of existing) columnIds.set(`${c.table}.${c.column}`, c.id);
  const creates: BatchItem[][] = [];
  let current: BatchItem[] = [];
  let columnCount = 0;
  const planned: {
    table: DbTable;
    ids: Map<string, string>;
    created: Map<string, { title: string; values: Record<string, unknown> }>;
  }[] = [];
  for (const table of tables) {
    const tableId = newId();
    const items: BatchItem[] = [
      {
        op: '만들기',
        client_key: `t:${table.key}`,
        record_id: tableId,
        kind: '테이블',
        title: nameFromComment(table.comment, table.name),
        field_values: {
          'tbl.lname': nameFromComment(table.comment, table.name),
          'tbl.pname': table.name,
          'tbl.schema': table.schema,
          'tbl.type': '기본',
          'tbl.view': '둘 다',
        },
      },
    ];
    const ids = new Map<string, string>();
    const created = new Map<string, { title: string; values: Record<string, unknown> }>();
    table.columns.forEach((column, index) => {
      const id = newId();
      ids.set(column.name, id);
      columnIds.set(`${table.name}.${column.name}`, id);
      const values: Record<string, unknown> = {
        'col.table': tableId,
        'col.order': index + 1,
        'col.lname': nameFromComment(column.comment, column.name),
        'col.pname': column.name,
        'col.ptype': column.type.slice(0, 200),
        'col.notnull': column.notNull,
        'col.pii': false,
        'col.enc': false,
        'col.view': '둘 다',
      };
      if (column.default !== undefined) values['col.default'] = column.default.slice(0, 500);
      created.set(column.name, { title: String(values['col.lname']), values });
      items.push({
        op: '만들기',
        client_key: `c:${table.key}.${column.name}`,
        record_id: id,
        kind: '컬럼',
        title: String(values['col.lname']),
        field_values: values,
      });
    });
    columnCount += table.columns.length;
    if (current.length && current.length + items.length > BATCH_LIMIT) {
      creates.push(current);
      current = [];
    }
    current.push(...items);
    planned.push({ table, ids, created });
  }
  if (current.length) creates.push(current);

  const linkItems: BatchItem[] = [];
  const unlinked: string[] = [];
  for (const { table, ids, created } of planned) {
    for (const fk of table.foreignKeys) {
      if (fk.columns.length !== 1 || fk.refColumns.length !== 1) {
        unlinked.push(`${table.name}(${fk.columns.join(', ')})`);
        continue;
      }
      const target = columnIds.get(`${fk.refTable.split('.').pop()}.${fk.refColumns[0]}`);
      const own = ids.get(fk.columns[0]!);
      const first = created.get(fk.columns[0]!);
      if (!target || !own || !first) {
        unlinked.push(`${table.name}.${fk.columns[0]}`);
        continue;
      }
      linkItems.push({
        op: '고치기',
        client_key: `fk:${table.key}.${fk.columns[0]}`,
        record_id: own,
        base_version: 1,
        title: first.title,
        field_values: { ...first.values, 'col.fk': target },
      });
    }
  }
  const links: BatchItem[][] = [];
  for (let i = 0; i < linkItems.length; i += BATCH_LIMIT)
    links.push(linkItems.slice(i, i + BATCH_LIMIT));
  return { creates, links, tables: tables.length, columns: columnCount, unlinked };
}
