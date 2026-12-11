/**
 * 상세 설계 쓰기의 순수 계산 — 상태 · 전이 줄의 편집 모습, 검사, 저장 값, 변경 요청 줄, 프로그램의 패키지 경로.
 * 전이는 상태를 이름이 아니라 편집 중의 열쇠로 가리켜, 상태 이름을 바꾸면 전이가 따라온다.
 */
import { lines, ORIGIN, type StateLine, type TransitionLine } from './detailed';

export type Values = Record<string, unknown>;
export type Errors = Record<string, string>;

export interface StateDraft extends Record<string, unknown> {
  key: string;
  lineId?: number;
  name: string;
  start: boolean;
  end: boolean;
}

export interface TransitionDraft extends Record<string, unknown> {
  key: string;
  lineId?: number;
  no?: string;
  /** 상태의 열쇠 · 시작점(ORIGIN) · 비움 */
  from: string;
  to: string;
  event: string;
  cond: string;
  perm: string;
}

export interface MachineDraft {
  title: string;
  table: string;
  states: StateDraft[];
  transitions: TransitionDraft[];
}

type Stored<T> = T & { line_id?: number };

const text = (value: unknown): string => (typeof value === 'string' ? value : '');

export function machineDraft(title: string, values: Values): MachineDraft {
  const states = lines<Stored<StateLine>>(values, 'sts_lines').map((line, index) => ({
    key: 's' + (line.line_id ?? 'n' + index),
    lineId: line.line_id,
    name: line['sts.name'],
    start: line['sts.start'],
    end: line['sts.end'],
  }));
  // 상태 표에 없는 이름은 그대로 둔다 — 저장할 때 걸린다
  const keyOf = (name: string) =>
    name === ORIGIN ? ORIGIN : (states.find((state) => state.name === name)?.key ?? '?' + name);
  const transitions = lines<Stored<TransitionLine>>(values, 'stt_lines').map((line, index) => ({
    key: 't' + (line.line_id ?? 'n' + index),
    lineId: line.line_id,
    no: line['stt.no'],
    from: keyOf(line['stt.from']),
    to: keyOf(line['stt.to']),
    event: line['stt.event'],
    cond: line['stt.cond'] ?? '',
    perm: line['stt.perm'] ?? '',
  }));
  return { title, table: text(values['stm.table']), states, transitions };
}

/** 상태가 아직 없는 새 상태 전이 */
export const EMPTY_MACHINE: MachineDraft = { title: '', table: '', states: [], transitions: [] };

/** 그 상태를 가리키는 전이 수 — 가리키는 전이가 있으면 빼지 않는다 */
export function usedBy(draft: MachineDraft, stateKey: string): number {
  return draft.transitions.filter((t) => t.from === stateKey || t.to === stateKey).length;
}

export function checkMachine(draft: MachineDraft): Errors {
  const errors: Errors = {};
  if (!draft.title.trim()) errors.title = '대상 이름을 적어 주세요';
  const names = draft.states.map((state) => state.name.trim());
  if (
    draft.states.filter((state) => state.start).length !== 1 ||
    new Set(names).size !== names.length
  )
    errors.states = '시작 상태가 하나가 아니거나 같은 이름의 상태가 있습니다';
  draft.states.forEach((state, index) => {
    const name = names[index]!;
    if (!name || name === ORIGIN || names.indexOf(name) !== index)
      errors['state:' + state.key] = '상태 이름을 적어 주세요 — 같은 이름은 쓸 수 없습니다';
  });
  const known = new Set(draft.states.map((state) => state.key));
  let broken = false;
  for (const t of draft.transitions) {
    const from = t.from !== ORIGIN && !known.has(t.from);
    const to = !known.has(t.to);
    const event = !t.event.trim();
    if (from || to || event) broken = true;
    if (from) errors['from:' + t.key] = '출발 상태를 골라 주세요';
    if (to) errors['to:' + t.key] = '도착 상태를 골라 주세요';
    if (event) errors['event:' + t.key] = '사건을 적어 주세요';
    if (t.cond.length > 20000) errors['cond:' + t.key] = '조건이 너무 깁니다';
  }
  if (broken) errors.transitions = '상태 표에 없는 상태를 가리키거나 사건이 빈 전이가 있습니다';
  return errors;
}

/** 저장할 값 묶음 — 편집하지 않는 칸은 그대로. 새 전이의 번호는 서버가 매긴다 */
export function machineValues(draft: MachineDraft, before: Values): Values {
  const nameOf = (key: string) =>
    key === ORIGIN ? ORIGIN : (draft.states.find((s) => s.key === key)?.name.trim() ?? '');
  const identity = (key: string, lineId: number | undefined) =>
    lineId === undefined ? { client_line_key: key } : { line_id: lineId };
  const values: Values = {
    ...before,
    sts_lines: draft.states.map((s) => ({
      ...identity(s.key, s.lineId),
      'sts.name': s.name.trim(),
      'sts.start': s.start,
      'sts.end': s.end,
    })),
    stt_lines: draft.transitions.map((t) => ({
      ...identity(t.key, t.lineId),
      ...(t.no ? { 'stt.no': t.no } : {}),
      'stt.from': nameOf(t.from),
      'stt.event': t.event.trim(),
      ...(t.cond.trim() ? { 'stt.cond': t.cond.trim() } : {}),
      'stt.to': nameOf(t.to),
      ...(t.perm.trim() ? { 'stt.perm': t.perm.trim() } : {}),
    })),
  };
  if (draft.table) values['stm.table'] = draft.table;
  else delete values['stm.table'];
  return values;
}

export interface Change {
  path: { field?: string; array?: string; line_id?: number; client_line_key?: string };
  new_value: unknown;
}

type AnyLine = Record<string, unknown> & { line_id?: number; client_line_key?: string };

const stable = (value: unknown): string =>
  JSON.stringify(value, (_, v: unknown) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)))
      : v,
  ) ?? '';

/** 변경 요청으로 올릴 바뀐 것 — 칸은 칸마다, 줄 배열은 바뀐 줄만 */
export function changesOf(before: Values, after: Values): Change[] {
  const changes: Change[] = [];
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    const old = before[key];
    const now = after[key];
    if (!Array.isArray(old) && !Array.isArray(now)) {
      if (stable(old) !== stable(now))
        changes.push({ path: { field: key }, new_value: now ?? null });
      continue;
    }
    const was = (old ?? []) as AnyLine[];
    const is = (now ?? []) as AnyLine[];
    for (const line of was) {
      if (line.line_id === undefined) continue;
      const next = is.find((candidate) => candidate.line_id === line.line_id);
      if (!next) changes.push({ path: { array: key, line_id: line.line_id }, new_value: null });
      else if (stable(next) !== stable(line)) {
        const { line_id: lineId, ...rest } = next;
        changes.push({ path: { array: key, line_id: lineId }, new_value: rest });
      }
    }
    for (const line of is) {
      if (line.line_id !== undefined) continue;
      const { client_line_key: clientKey, ...rest } = line;
      changes.push({ path: { array: key, client_line_key: String(clientKey) }, new_value: rest });
    }
  }
  return changes;
}

/** 아키텍처 요소 하나에서 경로 계산에 쓰는 것 */
export interface Element {
  id: string;
  title: string;
  kind: string;
  componentKind: string;
  parent: string;
  folder: string;
  codeRoot: string;
  layout: string;
  frame: string;
}

export function elementOf(row: { id: string; title?: string; field_values?: unknown }): Element {
  const v = (row.field_values ?? {}) as Values;
  return {
    id: row.id,
    title: row.title ?? '',
    kind: text(v['ael.kind']),
    componentKind: text(v['ael.comp_kind']),
    parent: text(v['ael.parent']),
    folder: text(v['ael.folder']),
    codeRoot: text(v['ael.code_root']),
    layout: text(v['ael.layout']),
    frame: text(v['ael.frame']),
  };
}

/** 모듈에서 부모를 따라 올라간 폴더 마디와 그 끝의 컨테이너 · 공유 코드 */
function climb(elements: ReadonlyMap<string, Element>, start: Element) {
  const folders: Element[] = [];
  const seen = new Set<string>();
  let node: Element | undefined = start;
  while (node && node.kind === '컴포넌트' && !seen.has(node.id)) {
    seen.add(node.id);
    folders.unshift(node);
    node = elements.get(node.parent);
  }
  return { folders, root: node };
}

/** 고를 수 있는 계층 — 그 모듈이 속한 컨테이너가 따르는 규칙 틀의 계층 */
export function layersOf(elements: ReadonlyMap<string, Element>, moduleId: string): Element[] {
  const picked = elements.get(moduleId);
  if (!picked) return [];
  const frame = climb(elements, picked).root?.frame;
  if (!frame) return [];
  return [...elements.values()].filter((e) => e.kind === '계층' && e.parent === frame);
}

export type PathResult = { path: string } | { path: null; why: string };

/** 패키지 경로 — 폴더까지만(파일 이름은 계산하지 않는다). 예외 폴더를 고르면 규칙의 계층 대신 그 폴더 */
export function packagePath(
  elements: ReadonlyMap<string, Element>,
  moduleId: string,
  layerId: string,
  exceptionId: string,
): PathResult {
  const none = (why: string): PathResult => ({ path: null, why });
  const exception = elements.get(exceptionId);
  const start = exception ?? elements.get(moduleId);
  if (!start) return none('모듈이 비어 있습니다');
  const { folders, root } = climb(elements, start);
  if (!root) return none('모듈이 컨테이너에 이어지지 않았습니다');
  if (!root.codeRoot) return none(`「${root.title}」의 코드 뿌리가 비어 있습니다`);
  const missing = folders.find((e) => !e.folder);
  if (missing) return none(`「${missing.title}」의 폴더 이름이 비어 있습니다`);
  const names = folders.map((e) => e.folder);
  if (!exception) {
    const layer = elements.get(layerId);
    if (!layer) return none('계층이 비어 있습니다');
    if (!layer.folder) return none(`「${layer.title}」 계층의 폴더 이름이 비어 있습니다`);
    if (!root.layout) return none(`「${root.title}」의 배치 방식이 비어 있습니다`);
    if (root.layout === '계층 먼저') names.unshift(layer.folder);
    else names.push(layer.folder);
  }
  return { path: [root.codeRoot, ...names].map((s) => s.replace(/^\/+|\/+$/g, '')).join('/') };
}

export interface ProgramDraft {
  title: string;
  description: string;
  values: Record<string, string>;
}

export const PROGRAM_KEYS = [
  'pgm.kind',
  'pgm.when',
  'pgm.module',
  'pgm.layer',
  'pgm.exc_folder',
  'pgm.input',
  'pgm.logic',
  'pgm.output',
  'pgm.exception',
  'pgm.perf',
] as const;

export function programDraft(title: string, description: string, values: Values): ProgramDraft {
  return {
    title,
    description,
    values: Object.fromEntries(PROGRAM_KEYS.map((key) => [key, text(values[key])])),
  };
}

export function programValues(draft: ProgramDraft, before: Values): Values {
  const values = { ...before };
  for (const key of PROGRAM_KEYS) {
    const value = (draft.values[key] ?? '').trim();
    if (value) values[key] = value;
    else delete values[key];
  }
  return values;
}

export function checkProgram(
  draft: ProgramDraft,
  elements: ReadonlyMap<string, Element> | undefined,
  /** 같은 이름의 다른 프로그램이 이미 놓인 모듈 · 종류 */
  taken: ReadonlyArray<{ title: string; module: string; kind: string }>,
): Errors {
  const errors: Errors = {};
  const title = draft.title.trim();
  const value = (key: string) => (draft.values[key] ?? '').trim();
  if (!title) errors.title = '이름을 적어 주세요';
  else if (
    taken.some(
      (other) =>
        other.title === title &&
        other.module === value('pgm.module') &&
        other.kind === value('pgm.kind'),
    )
  )
    errors.title = '같은 프로그램이 이미 있습니다';
  const layer = value('pgm.layer');
  if (
    layer &&
    elements &&
    !layersOf(elements, value('pgm.module')).some((item) => item.id === layer)
  )
    errors['pgm.layer'] =
      '이 모듈에는 그 계층이 없습니다 — 패키지 구조에서 모듈의 계층을 더하거나 다른 계층을 고릅니다';
  return errors;
}
