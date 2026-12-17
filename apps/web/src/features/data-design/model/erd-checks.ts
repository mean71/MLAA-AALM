import type { ColumnRecord, RelationRecord, TableRecord } from './data-design';

/** 설계 규칙 하나의 셈 — 걸린 테이블. 응답에 없는 칸이 드는 규칙은 셀 수 없음(null) — 0으로 세지 않는다 */
export interface RuleHit {
  name: string;
  /** 걸린 테이블 ID — null이면 셀 수 없음 */
  tables: Set<string> | null;
  /** 일부만 셀 수 있었음(예: 부모 컬럼이 읽은 범위 밖) — 「n 이상」 */
  partial?: boolean;
}

export interface ErdChecks {
  rules: RuleHit[];
  /** 외래 키 없는 관계 — 자식 쪽 FK 컬럼 짝이 없는 관계 */
  noKeyLines: Set<string>;
  /** 관계 없는 외래 키가 있는 테이블 — 참조 컬럼인데 어느 관계의 짝에도 없는 컬럼 */
  looseKeyTables: Set<string>;
}

export const RULE_TOTAL = 11;

const parentOf = (relation: RelationRecord) => relation.field_values?.['trl.parent'] ?? '';
const childOf = (relation: RelationRecord) => relation.field_values?.['trl.child'] ?? '';
const tableOf = (column: ColumnRecord) => column.field_values?.['col.table'] ?? '';
const isLogical = (column: ColumnRecord) => column.field_values?.['col.view'] !== '물리만';

/**
 * 그린 범위의 설계 규칙 11과 차이(외래 키 없는 관계 · 관계 없는 외래 키) — 받은 테이블 · 컬럼 · 관계에서 화면이 센다(저장하지 않음).
 * - scope: 그린 테이블(연 영역). 규칙은 이 테이블만 센다
 * - columns: 읽은 컬럼(없으면 컬럼이 드는 규칙은 셀 수 없음)
 * - relations: 프로젝트의 관계 전부(「관계가 없는 엔티티」는 영역 밖 관계도 본다)
 */
export function erdChecks(input: {
  scope: ReadonlySet<string>;
  tables: readonly TableRecord[];
  columns: readonly ColumnRecord[] | undefined;
  relations: readonly RelationRecord[];
}): ErdChecks {
  const { scope, tables, columns, relations } = input;
  const inScope = tables.filter((table) => scope.has(table.id));
  const scopedRelations = relations.filter(
    (relation) => scope.has(parentOf(relation)) || scope.has(childOf(relation)),
  );
  const pick = (test: (table: TableRecord) => boolean) =>
    new Set(inScope.filter(test).map((table) => table.id));
  const byTable = new Map<string, ColumnRecord[]>();
  for (const column of columns ?? [])
    byTable.set(tableOf(column), [...(byTable.get(tableOf(column)) ?? []), column]);
  const withColumns = <T>(count: () => T): T | null => (columns ? count() : null);

  // 외래 키 없는 관계 · 관계 없는 외래 키
  const noKeyLines = new Set(
    scopedRelations
      // 그린 선만 — 한쪽이 영역 밖인 관계는 선이 아니라 상자 꼬리표다
      .filter((relation) => scope.has(parentOf(relation)) && scope.has(childOf(relation)))
      // 짝 칸이 아예 없는 응답(옛 판)은 셀 수 없음 — 빈 목록일 때만 「외래 키 없음」
      .filter((relation) => relation.column_pairs !== undefined && !relation.column_pairs.length)
      .map((relation) => relation.id),
  );
  const paired = new Set(
    relations.flatMap((relation) => (relation.column_pairs ?? []).map((p) => p.child_column)),
  );
  const looseKeyTables = new Set(
    (columns ?? [])
      .filter(
        (column) =>
          scope.has(tableOf(column)) &&
          (column.key_role?.includes('FK') || Boolean(column.field_values?.['col.fk'])) &&
          !paired.has(column.id),
      )
      .map(tableOf),
  );

  // 식별 관계가 도는 테이블 — 식별 관계만의 고리(자기 참조 포함)
  const identOut = new Map<string, string[]>();
  for (const relation of relations)
    if (relation.field_values?.['trl.ident'])
      identOut.set(parentOf(relation), [
        ...(identOut.get(parentOf(relation)) ?? []),
        childOf(relation),
      ]);
  const inCycle = (start: string) => {
    const seen = new Set<string>();
    const stack = [...(identOut.get(start) ?? [])];
    while (stack.length) {
      const next = stack.pop()!;
      if (next === start) return true;
      if (seen.has(next)) continue;
      seen.add(next);
      stack.push(...(identOut.get(next) ?? []));
    }
    return false;
  };

  // 같은 이름인데 도메인이 다른 속성
  const domainsOf = new Map<string, Set<string>>();
  for (const column of columns ?? []) {
    const name = column.field_values?.['col.lname'];
    const domain = column.field_values?.['col.ldomain'];
    if (!name || !domain || !isLogical(column)) continue;
    domainsOf.set(name, (domainsOf.get(name) ?? new Set()).add(domain));
  }

  // 외래 키와 부모 키의 타입이 다름 — 부모 컬럼이 읽은 범위 밖이면 그 짝은 셀 수 없음
  const columnById = new Map((columns ?? []).map((column) => [column.id, column]));
  let unknownPairs = 0;
  const typeMismatch = new Set<string>();
  if (columns)
    for (const relation of scopedRelations)
      for (const pair of relation.column_pairs ?? []) {
        const parent = columnById.get(pair.parent_column);
        const child = columnById.get(pair.child_column);
        const a = parent?.field_values?.['col.ptype'];
        const b = child?.field_values?.['col.ptype'];
        if (!a || !b) {
          unknownPairs += 1;
          continue;
        }
        if (a !== b && scope.has(childOf(relation))) typeMismatch.add(childOf(relation));
      }

  const rules: RuleHit[] = [
    {
      name: '기본 키가 없는 테이블',
      tables: withColumns(() =>
        pick((t) => !(byTable.get(t.id) ?? []).some((c) => c.key_role?.startsWith('PK'))),
      ),
    },
    {
      name: '속성이 없는 엔티티',
      tables: withColumns(() => pick((t) => !(byTable.get(t.id) ?? []).some(isLogical))),
    },
    {
      name: '관계가 없는 엔티티',
      tables: pick(
        (t) =>
          !relations.some((relation) => parentOf(relation) === t.id || childOf(relation) === t.id),
      ),
    },
    { name: '식별 관계가 도는 엔티티', tables: pick((t) => inCycle(t.id)) },
    {
      name: '도메인이 없는 속성',
      tables: withColumns(() =>
        pick((t) =>
          (byTable.get(t.id) ?? []).some((c) => isLogical(c) && !c.field_values?.['col.ldomain']),
        ),
      ),
    },
    {
      name: '같은 이름인데 도메인이 다른 속성',
      tables: withColumns(() =>
        pick((t) =>
          (byTable.get(t.id) ?? []).some(
            (c) => (domainsOf.get(c.field_values?.['col.lname'] ?? '')?.size ?? 0) > 1,
          ),
        ),
      ),
    },
    {
      name: '물리 테이블이 없는 엔티티',
      tables: pick((t) => t.field_values?.['tbl.view'] === '논리만'),
    },
    {
      name: '외래 키와 부모 키의 타입이 다름',
      tables: withColumns(() => typeMismatch),
      ...(unknownPairs > 0 ? { partial: true } : {}),
    },
    {
      name: '논리에 없는 컬럼',
      tables: withColumns(() => pick((t) => (byTable.get(t.id) ?? []).some((c) => !isLogical(c)))),
    },
    // 응답에 인덱스 · 유일 제약이 없어 셀 수 없다
    { name: '인덱스가 받쳐 주지 않는 외래 키', tables: null },
    { name: '0..1 관계인데 유일 제약이 없는 외래 키', tables: null },
  ];
  return { rules, noKeyLines, looseKeyTables };
}

/** 머리 한 줄 — 「n / 11 설계 규칙에 걸림 · 외래 키 없는 선 m」, 걸린 것이 없으면 「설계 규칙에 걸린 것 없음」 */
export function ruleSummary(checks: ErdChecks): string {
  const hit = checks.rules.filter((rule) => rule.tables && rule.tables.size > 0).length;
  const lines = checks.noKeyLines.size;
  if (!hit && !lines) return '설계 규칙에 걸린 것 없음';
  return `${hit} / ${RULE_TOTAL} 설계 규칙에 걸림 · 외래 키 없는 선 ${lines}`;
}
