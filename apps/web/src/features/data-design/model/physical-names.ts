/**
 * 물리 이름 채우기 — 설계 자료(싣기 전 자료 파일의 기록)에 실제 DB의 테이블 · 컬럼 이름을 넣는다. 순수 함수.
 * DB 쪽 설명 글(COMMENT)에 붙은 꺾쇠 표지([ABC-12])와, 바깥에서 받은 「표지 → 기록 열쇠」 표로 잇는다.
 * 이미 물리 이름이 있으면 덮지 않는다. 표지가 없는 테이블은 여기서 잇지 않는다 — 화면의 대조가 컬럼 겹침으로 「추정 짝」을 낸다.
 */
import type { DbSchema } from './ddl';

export interface SeedRecord {
  key: string;
  kind: string;
  fields: Record<string, unknown>;
}

export interface TagMap {
  /** 테이블 표지 → 테이블 기록 열쇠 */
  tables: Record<string, string>;
  /** 컬럼 표지 → 그 표지를 가진 컬럼 기록 열쇠들 */
  columns: Record<string, string[]>;
}

export interface FillCounts {
  tables: number;
  columns: number;
  /** 표 안에 없는 표지 */
  unknownTags: number;
  /** 같은 기록에 다른 이름이 두 번 — 처음 것을 둔다 */
  conflicts: number;
}

const TAG = /\[([A-Za-z]+-\d+)\]/g;
const tagsOf = (text: string | undefined) => [...(text ?? '').matchAll(TAG)].map((m) => m[1]!);
const KEY_REF = '@key:';
const ref = (value: unknown) =>
  typeof value === 'string' && value.startsWith(KEY_REF) ? value.slice(KEY_REF.length) : value;

/** 기록을 고쳐 쓰지 않고 새 목록을 낸다 */
export function fillPhysicalNames(
  records: readonly SeedRecord[],
  db: DbSchema,
  tags: TagMap,
): { records: SeedRecord[]; counts: FillCounts } {
  const out = records.map((r) => ({ ...r, fields: { ...r.fields } }));
  const byKey = new Map(out.map((r) => [r.key, r]));
  const counts: FillCounts = { tables: 0, columns: 0, unknownTags: 0, conflicts: 0 };
  const put = (record: SeedRecord, field: string, value: string) => {
    const now = record.fields[field];
    if (now === undefined || now === '') {
      record.fields[field] = value;
      return true;
    }
    if (now !== value) counts.conflicts += 1;
    return false;
  };
  for (const table of db.tables) {
    const homes = new Set<string>();
    for (const tag of tagsOf(table.comment)) {
      const record = byKey.get(tags.tables[tag] ?? '');
      if (!record || record.kind !== '테이블') {
        counts.unknownTags += 1;
        continue;
      }
      homes.add(record.key);
      if (put(record, 'tbl.pname', table.name)) {
        counts.tables += 1;
        put(record, 'tbl.schema', table.schema);
      }
    }
    for (const column of table.columns) {
      for (const tag of tagsOf(column.comment)) {
        const candidates = (tags.columns[tag] ?? [])
          .map((key) => byKey.get(key))
          .filter((r): r is SeedRecord => r?.kind === '컬럼');
        if (!candidates.length) {
          counts.unknownTags += 1;
          continue;
        }
        const own = candidates.filter((r) => homes.has(String(ref(r.fields['col.table']))));
        for (const record of own.length ? own : candidates)
          if (put(record, 'col.pname', column.name)) counts.columns += 1;
      }
    }
  }
  return { records: out, counts };
}
