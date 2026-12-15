import type {
  FieldValuesCol,
  FieldValuesIdx,
  FieldValuesIntr,
  FieldValuesTbl,
  FieldValuesTcn,
  FieldValuesTrl,
} from '../../../shared/api/generated/types.gen';

/** 데이터 설계 기록 한 줄 — 조회 응답의 공통 꼴(종류마다 값 묶음이 다르다) */
export interface DesignRecord<Values> {
  id: string;
  no: string;
  title?: string;
  version: number;
  state: string;
  approved_version?: number;
  field_values?: Values;
  description?: string;
  column_count?: number;
  req_count?: number;
}

export type TableRecord = DesignRecord<FieldValuesTbl>;
export type ColumnRecord = DesignRecord<FieldValuesCol>;
export type RelationRecord = DesignRecord<FieldValuesTrl>;
export type RuleRecord = DesignRecord<FieldValuesIntr>;
export type ConstraintRecord = DesignRecord<FieldValuesTcn>;
export type IndexRecord = DesignRecord<FieldValuesIdx>;

/** 색인 · 제약의 컬럼 줄을 순서대로 「1. 이름」 글로 — 없는 컬럼(휴지통)은 그렇게 적는다 */
export function columnList(ids: readonly string[], columns: readonly ColumnRecord[]): string {
  const names = new Map(
    columns.map((column) => [
      column.id,
      column.field_values?.['col.pname'] || column.field_values?.['col.lname'] || column.no,
    ]),
  );
  return ids.map((id, index) => `${index + 1}. ${names.get(id) ?? '휴지통의 컬럼'}`).join(' · ');
}

/** 탭 — 발표 전에 여는 다섯(나머지 여섯은 자료가 실리면 연다 — 빈 탭을 두지 않는다) */
export const TABS = [
  { id: 'overview', label: '현황', note: '진척 · 채울 것' },
  { id: 'documents', label: '문서', note: '보기 · 내보내기' },
  { id: 'erd', label: '관계 모델', note: 'ERD · 관계 표' },
  { id: 'tables', label: '테이블 정의서', note: '테이블 · 컬럼' },
  { id: 'integrity', label: '무결성', note: '규칙 · 강제 위치' },
  { id: 'compare', label: '스키마 비교', note: '설계 ↔ 실제 DB' },
] as const;
export type HubTab = (typeof TABS)[number]['id'];

export const RULE_KINDS = ['사용자 정의', '개체', '참조', '도메인'] as const;
export const WHERES = [
  'DB 제약',
  'DB 제약 + 서비스',
  '트리거',
  '서비스',
  '검사기',
  '없음',
] as const;
export const TABLE_TYPES = ['기본', '행위', '연관', '이력', '코드'] as const;

/** 주제 영역이 비었을 때의 이름 */
export const NO_SUBJECT = '주제 영역 미정';

export const subjectOf = (table: TableRecord) => table.field_values?.['tbl.subject'] || NO_SUBJECT;

/** 주제 영역 하나의 요약 — 지도의 상자 하나 */
export interface SubjectSummary {
  name: string;
  tables: number;
  /** 영역 안 관계 수(부모 · 자식이 모두 이 영역) */
  inner: number;
  /** 영역을 건너는 관계 수(한쪽만 이 영역) */
  cross: number;
  /** 상태마다 테이블 수 */
  states: Record<string, number>;
}

/** 영역 사이 관계 한 줄 — 부모 영역 → 자식 영역 */
export interface SubjectLink {
  from: string;
  to: string;
  count: number;
}

/**
 * 주제 영역 지도 — 테이블 · 관계에서 영역마다의 수와 영역 사이 관계를 센다(저장하지 않는다). 영역은 테이블이 많은 차례, 같으면 이름 차례.
 * 관계의 부모나 자식이 받은 테이블 밖이면(볼 권한이 없거나 휴지통) 세지 않는다.
 */
export function subjectMap(
  tables: readonly TableRecord[],
  relations: readonly RelationRecord[],
): { subjects: SubjectSummary[]; links: SubjectLink[] } {
  const area = new Map(tables.map((table) => [table.id, subjectOf(table)]));
  const summary = new Map<string, SubjectSummary>();
  const ensure = (name: string) => {
    let found = summary.get(name);
    if (!found) {
      found = { name, tables: 0, inner: 0, cross: 0, states: {} };
      summary.set(name, found);
    }
    return found;
  };
  for (const table of tables) {
    const item = ensure(subjectOf(table));
    item.tables += 1;
    item.states[table.state] = (item.states[table.state] ?? 0) + 1;
  }
  const links = new Map<string, SubjectLink>();
  for (const relation of relations) {
    const parent = area.get(relation.field_values?.['trl.parent'] ?? '');
    const child = area.get(relation.field_values?.['trl.child'] ?? '');
    if (!parent || !child) continue;
    if (parent === child) {
      ensure(parent).inner += 1;
      continue;
    }
    ensure(parent).cross += 1;
    ensure(child).cross += 1;
    const key = parent + '\u0000' + child;
    const link = links.get(key) ?? { from: parent, to: child, count: 0 };
    link.count += 1;
    links.set(key, link);
  }
  const subjects = [...summary.values()].sort(
    (a, b) => b.tables - a.tables || a.name.localeCompare(b.name, 'ko'),
  );
  const order = new Map(subjects.map((item, index) => [item.name, index]));
  return {
    subjects,
    links: [...links.values()].sort(
      (a, b) =>
        b.count - a.count ||
        (order.get(a.from) ?? 0) - (order.get(b.from) ?? 0) ||
        (order.get(a.to) ?? 0) - (order.get(b.to) ?? 0),
    ),
  };
}

/** 현황의 단계 하나 — 단계는 서비스가 정한 차례이고 완료 여부는 지금 자료에서 계산한다 */
export interface Step {
  id: string;
  label: string;
  /** 완료 기준에 걸린 수(0이면 완료) */
  open: number;
  /** 지금 센 값의 글 */
  value: string;
  /** 가는 곳 — 탭과 그 조건 */
  to: { tab: HubTab; params?: Record<string, string> };
}

export interface Counts {
  tables: number;
  columns: number;
  relations: number;
  rules: number;
  /** 테이블 목록의 빠진 것 */
  tableGaps: Readonly<Record<string, number>>;
  /** 무결성 규칙의 빠진 것 */
  ruleGaps: Readonly<Record<string, number>>;
  /** 승인된 테이블 수 */
  approved: number;
}

/**
 * 데이터 설계의 단계 — 테이블 정의 → 컬럼 채우기 → 관계 잇기 → 개인정보 살피기 → 무결성 강제 위치 → 승인. 단계마다 지금 자료로 걸린 수를 센다
 * (저장 안 함). 물리 이름은 논리 설계 승인 뒤에 채우는 것이라 단계로 세지 않는다.
 */
export function steps(counts: Counts): Step[] {
  const noColumns = counts.tables > 0 && counts.columns === 0 ? counts.tables : 0;
  return [
    {
      id: 'tables',
      label: '테이블 정의',
      open: counts.tables === 0 ? 1 : 0,
      value: `테이블 ${counts.tables}`,
      to: { tab: 'tables' },
    },
    {
      id: 'columns',
      label: '컬럼 채우기',
      open: noColumns,
      value: `컬럼 ${counts.columns}`,
      to: { tab: 'tables' },
    },
    {
      id: 'relations',
      label: '관계 잇기',
      open: counts.tables > 1 && counts.relations === 0 ? 1 : 0,
      value: `관계 ${counts.relations}`,
      to: { tab: 'erd' },
    },
    {
      id: 'pii',
      label: '개인정보 살피기',
      open: counts.tableGaps['개인정보인데 암호화하지 않은 컬럼'] ?? 0,
      value: `개인정보인데 암호화하지 않은 컬럼 ${counts.tableGaps['개인정보인데 암호화하지 않은 컬럼'] ?? 0}`,
      to: { tab: 'tables', params: { only: '개인정보인데 암호화하지 않은 컬럼' } },
    },
    {
      id: 'integrity',
      label: '무결성 강제 위치',
      open: counts.ruleGaps['강제 위치 없음'] ?? 0,
      value: `강제 위치 없음 ${counts.ruleGaps['강제 위치 없음'] ?? 0} · 규칙 ${counts.rules}`,
      to: { tab: 'integrity', params: { only: '강제 위치 없음' } },
    },
    {
      id: 'approve',
      label: '논리 설계 승인',
      open: counts.tables - counts.approved,
      value: `승인 ${counts.approved} / 테이블 ${counts.tables}`,
      to: { tab: 'tables', params: { state: '초안' } },
    },
  ];
}

/** 다음 할 일 — 완료되지 않은 첫 단계(모두 완료면 없음) */
export const nextStep = (list: readonly Step[]) => list.find((step) => step.open > 0);

/** 탭 주소 — 탭과 조건을 질의로 */
export function tabPath(base: string, tab: HubTab, params?: Record<string, string>) {
  const query = new URLSearchParams(tab === 'overview' ? {} : { tab });
  for (const [name, value] of Object.entries(params ?? {})) if (value) query.set(name, value);
  const text = query.toString();
  return base + '/design/data' + (text ? '?' + text : '');
}

/** 테이블 상세 주소 */
export const tablePath = (base: string, id: string) =>
  base + '/design/data/tables/' + encodeURIComponent(id);

/** 관계 하나를 이 테이블에서 본 모양 — 상대 테이블과 방향 */
export function relationFrom(relation: RelationRecord, tableId: string) {
  const values = relation.field_values;
  const parent = values?.['trl.parent'] ?? '';
  const child = values?.['trl.child'] ?? '';
  if (parent === tableId && child === tableId) return { other: tableId, role: '자기 참조' };
  return parent === tableId
    ? { other: child, role: '부모 — 이 테이블을 가리키는 자식' }
    : { other: parent, role: '자식 — 이 테이블이 가리키는 부모' };
}

/** 자식의 부모 칸 — 관계의 부모 쪽 선택성(참이면 부모 없이도 자식이 있다) */
export function parentNeed(values: FieldValuesTrl | undefined) {
  if (!values) return '미정';
  return values['trl.optional'] ? '선택 — 부모 없이도 있음' : '필수';
}

/** 예 · 아니오 */
export const yesNo = (value: boolean | undefined) =>
  value === undefined ? '미정' : value ? '예' : '아니오';

/** ERD 보기 단계 — 영역(지도) · 이름만 · 키 · 전체 */
export const LEVELS = ['영역', '이름만', '키', '전체'] as const;
export type Level = (typeof LEVELS)[number];
export const levelOf = (value: string | null): Level =>
  (LEVELS as readonly string[]).includes(value ?? '') ? (value as Level) : '영역';

/** 읽는 이름 — 논리 이름이 정본, 물리 이름이 비면 논리 이름에 「물리 이름 미정」 */
export function tableName(table: TableRecord, physical: boolean): string {
  const logical = table.title ?? table.no;
  if (!physical) return logical;
  const name = table.field_values?.['tbl.pname'];
  return name ? name : `${logical} (물리 이름 미정)`;
}

export interface ErdBox {
  id: string;
  key: string;
  label: string;
  kind: string;
  sub?: string;
  band: string;
  tone: 'plain' | 'external';
}
/** ERD 선 끝 표지의 이름 — 그리는 모양은 ui/erd-notation */
export type ErdMark = 'one' | 'many' | 'zero-one';
export interface ErdLine {
  id: string;
  from: string;
  to: string;
  number: number;
  label?: string;
  /** 시작 = 부모 쪽 · 끝 = 자식 쪽 */
  marks: { start: ErdMark; end: ErdMark; dashed: boolean };
  relation: RelationRecord;
}

/**
 * ERD 표기 — 연 영역의 테이블(진하게) · 관계로 이어진 바깥 테이블(흐린 이웃)과 그 사이 관계를 그림 자료로 바꾼다. 이웃끼리의 관계는 넣지 않는다.
 * 선의 번호는 관계 표의 번호와 같다(그림 ↔ 표 짝). 끝 모양: 부모 쪽 하나 · 자식 쪽 1:1이면 하나 · 1:N이면 여럿, 자식이 부모 없이 있을 수 있으면 빈
 * 동그라미, 비식별 관계는 점선. 하위 유형은 상자 둘째 줄의 「← 상위 이름」 이름표만(선은 발표 뒤). 자기 참조는 부품이 고리로 그린다.
 */
export function erdGraph(
  tables: readonly TableRecord[],
  relations: readonly RelationRecord[],
  areas: readonly string[],
  options: { physical: boolean; detail?: ReadonlyMap<string, string> },
): {
  boxes: ErdBox[];
  lines: ErdLine[];
  bands: { id: string; label: string }[];
} {
  const opened = new Set(areas);
  const byId = new Map(tables.map((table) => [table.id, table]));
  const inside = new Set(tables.filter((t) => opened.has(subjectOf(t))).map((t) => t.id));
  const shown = new Set(inside);
  const touching = [...relations]
    .filter((relation) => {
      const parent = relation.field_values?.['trl.parent'] ?? '';
      const child = relation.field_values?.['trl.child'] ?? '';
      if (!byId.has(parent) || !byId.has(child)) return false;
      return inside.has(parent) || inside.has(child);
    })
    .sort((a, b) => a.no.localeCompare(b.no, 'en', { numeric: true }));
  for (const relation of touching) {
    shown.add(relation.field_values?.['trl.parent'] ?? '');
    shown.add(relation.field_values?.['trl.child'] ?? '');
  }
  const ordered = tables
    .filter((table) => shown.has(table.id))
    .sort((a, b) => a.no.localeCompare(b.no, 'en', { numeric: true }));
  const boxes: ErdBox[] = ordered.map((table) => {
    const values = table.field_values;
    const parent = values?.['tbl.super'] ? byId.get(values['tbl.super']) : undefined;
    const sub = [
      parent ? `← ${tableName(parent, options.physical)}` : '',
      options.detail?.get(table.id) ?? '',
    ]
      .filter(Boolean)
      .join(' · ');
    const outside = !inside.has(table.id);
    return {
      id: table.id,
      key: table.no,
      label: tableName(table, options.physical),
      kind: outside
        ? `이웃 · ${subjectOf(table)}`
        : `테이블${values?.['tbl.type'] ? ' · ' + values['tbl.type'] : ''}`,
      ...(sub ? { sub } : {}),
      band: subjectOf(table),
      tone: outside ? 'external' : 'plain',
    };
  });
  const bandNames = [...new Set([...areas, ...boxes.map((box) => box.band)])];
  const bands = bandNames.map((name) => ({
    id: name,
    label: opened.has(name) ? name : `${name} (이웃)`,
  }));
  const lines: ErdLine[] = touching.map((relation, index) => {
    const values = relation.field_values;
    return {
      id: relation.id,
      from: values?.['trl.parent'] ?? '',
      to: values?.['trl.child'] ?? '',
      number: index + 1,
      ...(relation.title ? { label: relation.title } : {}),
      marks: {
        start: values?.['trl.optional'] ? 'zero-one' : 'one',
        end: values?.['trl.card'] === '1:1' ? 'one' : 'many',
        dashed: !values?.['trl.ident'],
      },
      relation,
    };
  });
  return { boxes, lines, bands };
}

/** 상자 둘째 줄의 컬럼 글 — 키: 외래 키 컬럼 이름(둘까지 + 외 n) · 전체: 컬럼 수 */
export function columnDetail(
  columns: readonly ColumnRecord[],
  level: Level,
  physical: boolean,
): Map<string, string> {
  const grouped = new Map<string, ColumnRecord[]>();
  for (const column of columns) {
    const table = column.field_values?.['col.table'];
    if (!table) continue;
    grouped.set(table, [...(grouped.get(table) ?? []), column]);
  }
  const result = new Map<string, string>();
  for (const [table, list] of grouped) {
    if (level === '전체') {
      result.set(table, `컬럼 ${list.length}`);
      continue;
    }
    const names = list.map((column) =>
      physical && column.field_values?.['col.pname']
        ? column.field_values['col.pname']
        : (column.title ?? column.no),
    );
    result.set(
      table,
      `FK ${names.slice(0, 2).join(', ')}${names.length > 2 ? ` 외 ${names.length - 2}` : ''}`,
    );
  }
  return result;
}

/**
 * 관계의 FK 컬럼 찾기 — 자식 테이블의 컬럼 가운데 「가리키는 컬럼」이 부모 테이블의 컬럼인 것(컬럼 순서대로).
 * 관계 기록에는 FK 칸이 없어 컬럼에서 계산한다. 컬럼 목록을 한 번 묶어 두고 관계마다 부른다
 */
export function foreignKeyFinder(columns: readonly ColumnRecord[]) {
  const tableOf = new Map(columns.map((column) => [column.id, column.field_values?.['col.table']]));
  const byChild = new Map<string, ColumnRecord[]>();
  for (const column of columns) {
    const owner = column.field_values?.['col.table'];
    if (!owner || !column.field_values?.['col.fk']) continue;
    byChild.set(owner, [...(byChild.get(owner) ?? []), column]);
  }
  for (const list of byChild.values())
    list.sort(
      (a, b) =>
        (a.field_values?.['col.order'] ?? Number.MAX_SAFE_INTEGER) -
        (b.field_values?.['col.order'] ?? Number.MAX_SAFE_INTEGER),
    );
  return (relation: RelationRecord): ColumnRecord[] => {
    const parent = relation.field_values?.['trl.parent'];
    const child = relation.field_values?.['trl.child'];
    if (!parent || !child) return [];
    return (byChild.get(child) ?? []).filter(
      (column) => tableOf.get(column.field_values?.['col.fk'] ?? '') === parent,
    );
  };
}

/** 컬럼 이름 — 물리로 보면 물리 이름(비었으면 논리 이름) */
export function columnName(column: ColumnRecord, physical: boolean): string {
  const logical = column.field_values?.['col.lname'] || column.title || column.no;
  return physical ? column.field_values?.['col.pname'] || logical : logical;
}

/** 저장 위치 하나와 그곳에 담는 테이블 수 */
export interface StoreBand {
  storeId: string;
  count: number;
}

/**
 * 저장 위치마다 담는 테이블 수 — 테이블의 저장 위치 칸으로 센다(많은 순, 같으면 ID 순).
 * 저장 위치가 빈 테이블은 none으로 따로 센다.
 */
export function storeBands(tables: readonly TableRecord[]): { bands: StoreBand[]; none: number } {
  const counts = new Map<string, number>();
  let none = 0;
  for (const table of tables) {
    const store = table.field_values?.['tbl.store'];
    if (store) counts.set(store, (counts.get(store) ?? 0) + 1);
    else none += 1;
  }
  const bands = [...counts.entries()]
    .map(([storeId, count]) => ({ storeId, count }))
    .sort((a, b) => b.count - a.count || a.storeId.localeCompare(b.storeId));
  return { bands, none };
}

/** 머리 한 줄 — 저장 위치가 하나도 없으면 「저장 위치 미정」, 있으면 저장 위치마다 이름과 테이블 수(빈 테이블은 끝에 미정 n) */
export function storeSummary(
  stores: { bands: readonly StoreBand[]; none: number },
  nameOf: (storeId: string) => string,
): string {
  if (stores.bands.length === 0) return '저장 위치 미정';
  const parts = stores.bands.map((band) => `${nameOf(band.storeId)} ${band.count}`);
  if (stores.none > 0) parts.push(`미정 ${stores.none}`);
  return `저장 위치 ${parts.join(' · ')}`;
}
