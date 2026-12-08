/**
 * 기록 쓰기의 순수 계산 — 편집 패널 · 저장 충돌 · 버전 비교가 함께 쓴다(서버를 부르지 않는다).
 * 한 기록의 모습(스냅숏)은 제목 · 설명 · 값 묶음(줄 배열 포함)이다.
 */
import {
  fieldText,
  lineText,
  type FieldScreen,
  type FieldValues,
  type KindScreen,
  type LineValues,
} from './kind-screen';

/** 제목 · 설명 자리의 칸 키 — 값 묶음의 칸과 같은 줄에서 다룬다 */
export const TITLE_KEY = '@title';
export const BODY_KEY = '@description';

/** 기록 한 버전의 모습 */
export interface RecordSnapshot {
  title: string;
  description?: string;
  values: FieldValues;
}

/** 서버가 준 기록에서 모습을 읽는다 */
export function snapshotOf(record: object | undefined): RecordSnapshot {
  const value = (record ?? {}) as {
    title?: unknown;
    description?: unknown;
    field_values?: unknown;
  };
  const values =
    typeof value.field_values === 'object' && value.field_values !== null
      ? (value.field_values as FieldValues)
      : {};
  return {
    title: typeof value.title === 'string' ? value.title : '',
    description: typeof value.description === 'string' ? value.description : undefined,
    values,
  };
}

/** 빈 값 — 없음 · 빈 글 · 빈 배열은 모두 같은 「비어 있음」 */
function empty(value: unknown): boolean {
  return (
    value === undefined || value === null || value === '' || (Array.isArray(value) && !value.length)
  );
}

/** 두 값이 같은가 — 빈 값끼리는 같고, 배열 · 객체는 글로 견준다 */
export function sameValue(a: unknown, b: unknown): boolean {
  if (empty(a) && empty(b)) return true;
  return JSON.stringify(a) === JSON.stringify(b);
}

/** 견줄 칸 — 제목 · (설명을 쓰는 종류면) 설명 · 줄 배열 밖의 칸. 이름과 값의 글을 함께 */
export interface CompareField {
  key: string;
  label: string;
  text: (value: unknown) => string;
}

export function compareFields(screen: KindScreen): CompareField[] {
  const plain = (value: unknown) => (empty(value) ? '' : String(value));
  return [
    { key: TITLE_KEY, label: '이름', text: plain },
    ...(screen.detailFields.includes(BODY_KEY)
      ? [{ key: BODY_KEY, label: '설명', text: plain }]
      : []),
    ...screen.fields.map((field: FieldScreen) => ({
      key: field.key,
      label: field.label,
      text: (value: unknown) => (empty(value) ? '' : fieldText(field, value)),
    })),
  ];
}

/** 모습에서 칸 값 하나 */
export function valueAt(snapshot: RecordSnapshot, key: string): unknown {
  if (key === TITLE_KEY) return snapshot.title;
  if (key === BODY_KEY) return snapshot.description;
  return snapshot.values[key];
}

/** 앞 모습과 뒤 모습에서 달라진 칸 키(줄 배열 포함) */
export function changedKeys(
  screen: KindScreen,
  before: RecordSnapshot,
  after: RecordSnapshot,
): string[] {
  const keys = [
    ...compareFields(screen).map((field) => field.key),
    ...screen.lineArrays.map((array) => array.name),
  ];
  return keys.filter((key) => !sameValue(valueAt(before, key), valueAt(after, key)));
}

/** 모습에 칸 값 하나를 놓은 새 모습 */
function withValue(snapshot: RecordSnapshot, key: string, value: unknown): RecordSnapshot {
  if (key === TITLE_KEY) return { ...snapshot, title: typeof value === 'string' ? value : '' };
  if (key === BODY_KEY)
    return { ...snapshot, description: typeof value === 'string' ? value : undefined };
  const values = { ...snapshot.values };
  if (value === undefined) delete values[key];
  else values[key] = value;
  return { ...snapshot, values };
}

/** 충돌 표의 한 줄 — 내가 연 판 · 지금 서버 판 · 내가 적은 것 */
export interface ConflictRow {
  key: string;
  label: string;
  base: string;
  theirs: string;
  mine: string;
  /** 그 사이 서버에서 바뀌었나 */
  theirsChanged: boolean;
  /** 내가 바꿨나 */
  mineChanged: boolean;
  /** 둘 다 같은 칸을 다르게 바꿈 — 내 것을 다시 적용하면 서버 값을 덮는다 */
  clash: boolean;
}

/** 줄 배열의 글 — 줄 수와 줄마다 첫 칸들 */
function linesText(screen: KindScreen, name: string, value: unknown): string {
  const array = screen.lineArrays.find((item) => item.name === name);
  const lines = Array.isArray(value) ? (value as LineValues[]) : [];
  if (!array || !lines.length) return '';
  return lines
    .map((line) => array.columns.map((column) => lineText(column, line[column.key])).join(' '))
    .join(' · ');
}

/** 저장 충돌 — 서버에서 바뀌었거나 내가 바꾼 칸만 줄로 낸다 */
export function conflictRows(
  screen: KindScreen,
  base: RecordSnapshot,
  theirs: RecordSnapshot,
  mine: RecordSnapshot,
): ConflictRow[] {
  const rows: ConflictRow[] = [];
  const add = (key: string, label: string, text: (value: unknown) => string) => {
    const b = valueAt(base, key);
    const t = valueAt(theirs, key);
    const m = valueAt(mine, key);
    const theirsChanged = !sameValue(b, t);
    const mineChanged = !sameValue(b, m);
    if (!theirsChanged && !mineChanged) return;
    rows.push({
      key,
      label,
      base: text(b),
      theirs: text(t),
      mine: text(m),
      theirsChanged,
      mineChanged,
      clash: theirsChanged && mineChanged && !sameValue(t, m),
    });
  };
  for (const field of compareFields(screen)) add(field.key, field.label, field.text);
  for (const array of screen.lineArrays)
    add(array.name, array.label, (value) => linesText(screen, array.name, value));
  return rows;
}

/**
 * 내 것 다시 적용 — 지금 서버 판 위에 내가 바꾼 칸만 얹는다(내가 바꾸지 않은 칸은 서버 값 그대로).
 * 줄 배열은 통째로 — 내가 바꿨으면 내 줄, 아니면 서버 줄.
 */
export function reapply(
  screen: KindScreen,
  base: RecordSnapshot,
  theirs: RecordSnapshot,
  mine: RecordSnapshot,
): RecordSnapshot {
  let next = theirs;
  for (const key of changedKeys(screen, base, mine))
    next = withValue(next, key, valueAt(mine, key));
  return next;
}

/** 칸 검사 — 꼭 있어야 하는 칸 · 글자 수 · 정수 · 날짜 · 꼴. 칸 키 → 까닭 */
export function checkDraft(screen: KindScreen, draft: RecordSnapshot): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!draft.title.trim()) errors[TITLE_KEY] = '이름을 적어 주세요';
  for (const field of screen.fields) {
    const value = draft.values[field.key];
    if (empty(value)) {
      if (field.required) errors[field.key] = field.label + '을(를) 정해 주세요';
      continue;
    }
    if (field.type === 'integer' && !Number.isSafeInteger(value)) {
      errors[field.key] = '정수로 적어 주세요';
    } else if (field.type === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(String(value))) {
      errors[field.key] = '날짜를 골라 주세요';
    } else if (typeof value === 'string' && field.max !== undefined && value.length > field.max) {
      errors[field.key] = `${field.max}자 안으로 적어 주세요(지금 ${value.length}자)`;
    } else if (
      typeof value === 'string' &&
      field.pattern &&
      !new RegExp(field.pattern.regex).test(value)
    ) {
      errors[field.key] = field.pattern.message;
    }
  }
  return errors;
}

/** 서버가 준 칸 오류(경로 /title · /field_values/<키> · /description)를 칸 키로 */
export function fieldOfPath(path: string): string | null {
  if (path === '/title') return TITLE_KEY;
  if (path === '/description') return BODY_KEY;
  const match = /^\/field_values\/([^/]+)/.exec(path);
  return match ? match[1]! : null;
}

/** 두 버전 비교의 칸 줄 */
export interface FieldDiffRow {
  key: string;
  label: string;
  before: string;
  after: string;
  changed: boolean;
}

/** 두 버전 비교의 줄 배열 줄 — 줄 ID로 짝짓는다(줄 ID가 없으면 차례로) */
export interface LineDiffRow {
  key: string;
  array: string;
  arrayLabel: string;
  kind: '더함' | '뺌' | '바뀜' | '같음';
  before: string;
  after: string;
}

export interface VersionDiff {
  fields: FieldDiffRow[];
  lines: LineDiffRow[];
  counts: { fields: number; added: number; removed: number; changed: number };
}

function lineId(line: LineValues, index: number): string {
  return line.line_id !== undefined ? 'id' + line.line_id : 'n' + index;
}

/** 두 모습을 칸마다 · 줄마다 견준다 */
export function diffSnapshots(
  screen: KindScreen,
  before: RecordSnapshot,
  after: RecordSnapshot,
): VersionDiff {
  const fields = compareFields(screen).map((field) => {
    const a = valueAt(before, field.key);
    const b = valueAt(after, field.key);
    return {
      key: field.key,
      label: field.label,
      before: field.text(a),
      after: field.text(b),
      changed: !sameValue(a, b),
    };
  });
  const lines: LineDiffRow[] = [];
  for (const array of screen.lineArrays) {
    const text = (line: LineValues | undefined) =>
      line ? array.columns.map((column) => lineText(column, line[column.key])).join(' · ') : '';
    const old = Array.isArray(before.values[array.name])
      ? (before.values[array.name] as LineValues[])
      : [];
    const now = Array.isArray(after.values[array.name])
      ? (after.values[array.name] as LineValues[])
      : [];
    const oldById = new Map(old.map((line, index) => [lineId(line, index), line]));
    const seen = new Set<string>();
    now.forEach((line, index) => {
      const id = lineId(line, index);
      seen.add(id);
      const was = oldById.get(id);
      const kind = !was ? '더함' : text(was) === text(line) ? '같음' : '바뀜';
      lines.push({
        key: array.name + ':' + id,
        array: array.name,
        arrayLabel: array.label,
        kind,
        before: text(was),
        after: text(line),
      });
    });
    old.forEach((line, index) => {
      const id = lineId(line, index);
      if (seen.has(id)) return;
      lines.push({
        key: array.name + ':' + id,
        array: array.name,
        arrayLabel: array.label,
        kind: '뺌',
        before: text(line),
        after: '',
      });
    });
  }
  return {
    fields,
    lines,
    counts: {
      fields: fields.filter((row) => row.changed).length,
      added: lines.filter((row) => row.kind === '더함').length,
      removed: lines.filter((row) => row.kind === '뺌').length,
      changed: lines.filter((row) => row.kind === '바뀜').length,
    },
  };
}

/** 바뀐 것 수의 글 — 「바뀐 칸 2 · 줄 더함 1 · 뺌 1」, 없으면 빈 글 */
export function diffSummary(diff: VersionDiff): string {
  const parts = [
    diff.counts.fields ? `바뀐 칸 ${diff.counts.fields}` : '',
    diff.counts.added ? `줄 더함 ${diff.counts.added}` : '',
    diff.counts.removed ? `줄 뺌 ${diff.counts.removed}` : '',
    diff.counts.changed ? `줄 바뀜 ${diff.counts.changed}` : '',
  ].filter(Boolean);
  return parts.join(' · ');
}
