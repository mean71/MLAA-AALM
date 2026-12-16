/**
 * 데이터 설계 현황의 셈 — 순수 함수. 열 때마다 지금 자료(ERD 조회의 테이블 · 컬럼 · 관계)로 세고 저장하지 않는다.
 * 엔티티 = 「물리만」이 아닌 테이블 기록, 테이블 = 「논리만」이 아닌 테이블 기록(한 기록이 논리 · 물리를 함께 진다 — 표시 칸).
 * 속성 = 「물리만」이 아닌 컬럼 기록.
 */
import type { ColumnRecord, RelationRecord, TableRecord } from './data-design';

const NO_AREA = '주제 영역 없음';

const tableView = (table: TableRecord) => table.field_values?.['tbl.view'] || '둘 다';
const columnView = (column: ColumnRecord) => column.field_values?.['col.view'] || '둘 다';
export const isEntity = (table: TableRecord) => tableView(table) !== '물리만';
export const isPhysical = (table: TableRecord) => tableView(table) !== '논리만';
const areaOf = (table: TableRecord) => table.field_values?.['tbl.subject'] || NO_AREA;

/** 주제 영역 표의 한 줄 */
export interface AreaRow {
  name: string;
  entities: number;
  attributes: number;
  tables: number;
  inner: number;
  cross: number;
  pii: number;
}

/** 주제 영역마다의 규모 — 엔티티가 많은 순(같으면 이름 순) */
export function areaRows(
  tables: readonly TableRecord[],
  columns: readonly ColumnRecord[],
  relations: readonly RelationRecord[],
): AreaRow[] {
  const area = new Map(tables.map((table) => [table.id, areaOf(table)]));
  const rows = new Map<string, AreaRow>();
  const ensure = (name: string) => {
    let row = rows.get(name);
    if (!row) {
      row = { name, entities: 0, attributes: 0, tables: 0, inner: 0, cross: 0, pii: 0 };
      rows.set(name, row);
    }
    return row;
  };
  for (const table of tables) {
    const row = ensure(areaOf(table));
    if (isEntity(table)) row.entities += 1;
    if (isPhysical(table)) row.tables += 1;
  }
  for (const column of columns) {
    const name = area.get(column.field_values?.['col.table'] ?? '');
    if (!name) continue;
    const row = ensure(name);
    if (columnView(column) !== '물리만') row.attributes += 1;
    if (column.field_values?.['col.pii']) row.pii += 1;
  }
  for (const relation of relations) {
    const parent = area.get(relation.field_values?.['trl.parent'] ?? '');
    const child = area.get(relation.field_values?.['trl.child'] ?? '');
    if (!parent || !child) continue;
    if (parent === child) ensure(parent).inner += 1;
    else {
      ensure(parent).cross += 1;
      ensure(child).cross += 1;
    }
  }
  return [...rows.values()].sort(
    (a, b) => b.entities - a.entities || a.name.localeCompare(b.name, 'ko'),
  );
}

/** 자식 관계가 많은 엔티티 — 부모 쪽 관계 수가 많은 순으로 몇 개(자기 참조는 세지 않음, 0은 뺌) */
export function hubEntities(
  tables: readonly TableRecord[],
  relations: readonly RelationRecord[],
  limit = 8,
): { table: TableRecord; children: number }[] {
  const count = new Map<string, number>();
  for (const relation of relations) {
    const parent = relation.field_values?.['trl.parent'] ?? '';
    if (!parent || parent === relation.field_values?.['trl.child']) continue;
    count.set(parent, (count.get(parent) ?? 0) + 1);
  }
  return tables
    .filter((table) => isEntity(table) && (count.get(table.id) ?? 0) > 0)
    .map((table) => ({ table, children: count.get(table.id) ?? 0 }))
    .sort((a, b) => b.children - a.children || a.table.no.localeCompare(b.table.no))
    .slice(0, limit);
}

/** 컬럼이 많은 테이블 — 컬럼 수가 많은 순으로 몇 개(물리 테이블만, 컬럼 0은 뺌) */
export function bigTables(
  tables: readonly TableRecord[],
  columns: readonly ColumnRecord[],
  limit = 8,
): { table: TableRecord; columns: number }[] {
  const count = new Map<string, number>();
  for (const column of columns) {
    const owner = column.field_values?.['col.table'] ?? '';
    if (columnView(column) === '논리만') continue;
    count.set(owner, (count.get(owner) ?? 0) + 1);
  }
  return tables
    .filter((table) => isPhysical(table) && (count.get(table.id) ?? 0) > 0)
    .map((table) => ({ table, columns: count.get(table.id) ?? 0 }))
    .sort((a, b) => b.columns - a.columns || a.table.no.localeCompare(b.table.no))
    .slice(0, limit);
}

/** 논리 ↔ 물리 대조 한 줄 — 만들지 않기로 한 것을 셀 자료가 없으면 undefined */
export interface ReflectRow {
  label: string;
  value: number;
  total: number;
  skipped?: number;
}

/**
 * 엔티티 → 테이블: 엔티티 가운데 테이블도 있는 것(표시 「둘 다」), 만들지 않기로 한 것 = 「논리만」.
 * 관계 → 외래 키: 컬럼 짝(적힌 것 · 참조 컬럼에서 계산한 것)이 있는 관계.
 * 불변식 → 강제 위치: 강제 위치가 있는 무결성 규칙(규칙 수와 「강제 위치 없음」 수는 서버가 셈).
 */
export function reflectRows(
  tables: readonly TableRecord[],
  relations: readonly RelationRecord[],
  rules: { total: number; noPlace: number },
): ReflectRow[] {
  const entities = tables.filter(isEntity);
  return [
    {
      label: '엔티티 → 테이블',
      value: entities.filter((table) => tableView(table) === '둘 다').length,
      total: entities.length,
      skipped: entities.filter((table) => tableView(table) === '논리만').length,
    },
    {
      label: '관계 → 외래 키',
      value: relations.filter((relation) => (relation.column_pairs ?? []).length > 0).length,
      total: relations.length,
    },
    {
      label: '불변식 → 강제 위치',
      value: rules.total - rules.noPlace,
      total: rules.total,
    },
  ];
}

/** 띠 한 칸 — 이름과 수 */
export interface BandPart {
  name: string;
  count: number;
}

/** 엔티티 유형 차례(테이블 유형 칸의 고르는 값 차례) — 적지 않은 것은 「유형 없음」으로 끝에 */
export const ENTITY_TYPES = ['기본', '이력', '행위', '연관', '코드'] as const;
export const NO_TYPE = '유형 없음';

/** 엔티티 유형별 수 — 엔티티(「물리만」이 아닌 테이블 기록)의 유형 칸을 센다. 0인 유형은 띠에서 뺀다 */
export function entityTypeParts(tables: readonly TableRecord[]): BandPart[] {
  const counts = new Map<string, number>();
  for (const table of tables.filter(isEntity)) {
    const type = table.field_values?.['tbl.type'] || NO_TYPE;
    counts.set(type, (counts.get(type) ?? 0) + 1);
  }
  const known: string[] = [...ENTITY_TYPES];
  const order = [
    ...known,
    ...[...counts.keys()].filter((name) => !known.includes(name) && name !== NO_TYPE).sort(),
    NO_TYPE,
  ];
  return order
    .map((name) => ({ name, count: counts.get(name) ?? 0 }))
    .filter((part) => part.count > 0);
}

/** 규칙의 강제 위치 차례(규칙 편집 칸의 고르는 값 차례, 「없음」 뺌 — 그것은 「강제 위치 없음」으로 서버가 센다) */
export const RULE_PLACES = ['DB 제약', 'DB 제약 + 서비스', '트리거', '서비스', '검사기'] as const;
export const NO_PLACE = '강제 위치 없음';

/**
 * 인덱스가 받쳐 주지 않는 외래 키 — 참조 컬럼(외래 키)이 적힌 물리 컬럼 가운데, 같은 테이블의 인덱스나
 * 기본 키 · 유일 키 제약의 첫 컬럼이 아닌 것. 부모를 지우거나 고칠 때와 자식 목록을 읽을 때 그 컬럼으로 찾으므로
 * 첫 컬럼에 둔 인덱스가 있어야 받친다(둘째 이하 컬럼은 받치지 못한다).
 */
export function unbackedForeignKeys(
  columns: readonly ColumnRecord[],
  indexes: readonly { field_values?: unknown }[],
  constraints: readonly { field_values?: unknown }[],
): ColumnRecord[] {
  const values = (record: { field_values?: unknown }) =>
    (record.field_values ?? {}) as Record<string, unknown>;
  const first = (lines: unknown, key: string) =>
    Array.isArray(lines)
      ? ((lines[0] as Record<string, unknown> | undefined)?.[key] as string | undefined)
      : undefined;
  const backed = new Set<string>();
  for (const index of indexes) {
    const column = first(values(index).idxc_lines, 'idc.col');
    if (column) backed.add(column);
  }
  for (const constraint of constraints) {
    const kind = values(constraint)['tcn.kind'];
    if (kind !== '기본 키' && kind !== '유일 키') continue;
    const column = first(values(constraint).tcnc_lines, 'tcc.col');
    if (column) backed.add(column);
  }
  return columns.filter(
    (column) =>
      Boolean(column.field_values?.['col.fk']) &&
      columnView(column) !== '논리만' &&
      !backed.has(column.id),
  );
}
