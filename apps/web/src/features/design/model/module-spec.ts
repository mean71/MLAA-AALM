/** 모듈 명세 — 모듈 목록 줄 · 파일 요약 · 끊긴 목록 글 · 저장할 값 묶음(순수 계산) */

/** 목록과 저장에 쓰는 기록 모양 — 생성 타입의 RecordView와 맞는 칸만 */
interface ElementRecord {
  id: string;
  no: string;
  title?: string | null;
  field_values?: unknown;
}

export interface ModuleRow {
  id: string;
  no: string;
  name: string;
  /** 패키지 폴더 — 비면 빈 글 */
  folder: string;
  /** 부모가 묶음 폴더면 그 이름, 아니면 빈 글 */
  group: string;
}

function valuesOf(record: ElementRecord | undefined): Record<string, unknown> {
  const values = record?.field_values;
  return values && typeof values === 'object' ? (values as Record<string, unknown>) : {};
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

/** 아키텍처 요소 가운데 모듈(컴포넌트 · 컴포넌트 종류 「모듈」)만, 받은 차례 그대로 */
export function moduleRows(elements: readonly ElementRecord[]): ModuleRow[] {
  const byId = new Map(elements.map((row) => [row.id, row]));
  return elements
    .filter((row) => {
      const v = valuesOf(row);
      return v['ael.kind'] === '컴포넌트' && v['ael.comp_kind'] === '모듈';
    })
    .map((row) => {
      const v = valuesOf(row);
      const parent = byId.get(text(v['ael.parent']));
      const parentValues = valuesOf(parent);
      const grouped =
        parentValues['ael.kind'] === '컴포넌트' && parentValues['ael.comp_kind'] === '묶음 폴더';
      return {
        id: row.id,
        no: row.no,
        name: row.title ?? row.no,
        folder: text(v['ael.folder']),
        group: grouped ? (parent?.title ?? parent?.no ?? '') : '',
      };
    });
}

/** 번호 · 이름 · 폴더에서 찾기 — 앞뒤 빈칸은 지우고 큰 · 작은 글자를 가리지 않는다 */
export function findModules(rows: readonly ModuleRow[], keyword: string): ModuleRow[] {
  const word = keyword.trim().toLowerCase();
  if (!word) return [...rows];
  return rows.filter((row) =>
    [row.no, row.name, row.folder].some((value) => value.toLowerCase().includes(word)),
  );
}

/** 파일 요약 — 「프로그램 n — 종류 a · 종류 b …」, 종류가 빈 것은 「종류 미정」, 없으면 「프로그램 없음」 */
export function fileSummary(
  total: number,
  kinds: ReadonlyArray<{ kind: string; count: number }>,
): string {
  if (!total) return '프로그램 없음';
  const parts = kinds.map((k) => `${k.kind.trim() || '종류 미정'} ${k.count}`);
  return `프로그램 ${total}` + (parts.length ? ' — ' + parts.join(' · ') : '');
}

/** 50줄에서 끊긴 목록의 끝 글 — 다 보이면 빈 글 */
export function moreText(total: number, shown: number, owner: string): string {
  return total > shown ? `… 더 ${total - shown}건 — ${owner}에서 봅니다` : '';
}

/** 저장할 값 묶음 — 다른 칸은 그대로 두고 책임 · 명세 글만 바꾼다(비우면 칸을 뺀다) */
export function moduleValues(
  before: Record<string, unknown>,
  responsibility: string,
  spec: string,
): Record<string, unknown> {
  const next: Record<string, unknown> = { ...before };
  for (const [key, value] of [
    ['ael.resp', responsibility],
    ['ael.spec', spec],
  ] as const) {
    if (value.trim()) next[key] = value;
    else delete next[key];
  }
  return next;
}
