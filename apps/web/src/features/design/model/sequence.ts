/**
 * 시퀀스의 편집 모습과 계산 — 참여자 · 메시지 · 조각 줄. 순번은 줄 차례(1부터)라 저장할 때 다시 매긴다.
 * 메시지는 참여자를 편집 중의 열쇠로 가리켜 참여자 차례를 바꿔도 따라오고, 조각은 메시지의 차례(처음 · 끝)를 덮는다.
 */
import { lines } from './detailed';
import type { Errors, Values } from './detailed-write';

export const FRAGMENT_KINDS = ['대안', '선택', '반복'] as const;
export const PARTICIPANT_KINDS = ['사람', '컨테이너', '바깥 시스템'] as const;

export interface Participant {
  key: string;
  lineId?: number;
  el: string;
}

export interface Message {
  key: string;
  lineId?: number;
  /** 참여자의 열쇠(비면 아직 안 고름) */
  from: string;
  to: string;
  text: string;
  api: string;
  sync: boolean;
  reply: boolean;
}

export interface Fragment {
  key: string;
  lineId?: number;
  kind: string;
  cond: string;
  /** 덮는 메시지의 차례(1부터) */
  first: number;
  last: number;
}

export interface SequenceDraft {
  title: string;
  participants: Participant[];
  messages: Message[];
  fragments: Fragment[];
}

export const EMPTY_SEQUENCE: SequenceDraft = {
  title: '',
  participants: [],
  messages: [],
  fragments: [],
};

type Line = Record<string, unknown> & { line_id?: number };

const text = (value: unknown): string => (typeof value === 'string' ? value : '');

/** 순번 칸의 숫자 차례로 — 저장된 줄의 순서는 보장되지 않는다 */
function ordered(values: Values, array: string, field: string): Line[] {
  return [...lines<Line>(values, array)].sort((a, b) => Number(a[field]) - Number(b[field]));
}

export function sequenceDraft(title: string, values: Values): SequenceDraft {
  const key = (prefix: string, line: Line, index: number) => prefix + (line.line_id ?? 'n' + index);
  const participantLines = ordered(values, 'sqp_lines', 'sqp.no');
  const participants = participantLines.map((line, index) => ({
    key: key('p', line, index),
    lineId: line.line_id,
    el: text(line['sqp.el']),
  }));
  const participantKey = (no: unknown) => {
    const index = participantLines.findIndex((line) => line['sqp.no'] === no);
    return participants[index]?.key ?? '';
  };
  const messageLines = ordered(values, 'sqm_lines', 'sqm.no');
  const position = (no: unknown) => messageLines.findIndex((line) => line['sqm.no'] === no) + 1;
  return {
    title,
    participants,
    messages: messageLines.map((line, index) => ({
      key: key('m', line, index),
      lineId: line.line_id,
      from: participantKey(line['sqm.from']),
      to: participantKey(line['sqm.to']),
      text: text(line['sqm.text']),
      api: text(line['sqm.api']),
      sync: line['sqm.sync'] !== false,
      reply: line['sqm.reply'] === true,
    })),
    fragments: ordered(values, 'sqf_lines', 'sqf.no').map((line, index) => ({
      key: key('f', line, index),
      lineId: line.line_id,
      kind: text(line['sqf.kind']),
      cond: text(line['sqf.cond']),
      first: position(line['sqf.first']),
      last: position(line['sqf.last']),
    })),
  };
}

/** 저장할 값 묶음 — 편집하지 않는 칸은 그대로 */
export function sequenceValues(draft: SequenceDraft, before: Values): Values {
  const identity = (key: string, lineId: number | undefined) =>
    lineId === undefined ? { client_line_key: key } : { line_id: lineId };
  const noOf = (key: string) => String(draft.participants.findIndex((p) => p.key === key) + 1);
  return {
    ...before,
    sqp_lines: draft.participants.map((p, index) => ({
      ...identity(p.key, p.lineId),
      'sqp.no': String(index + 1),
      'sqp.el': p.el,
    })),
    sqm_lines: draft.messages.map((m, index) => ({
      ...identity(m.key, m.lineId),
      'sqm.no': String(index + 1),
      'sqm.from': noOf(m.from),
      'sqm.to': noOf(m.to),
      'sqm.text': m.text.trim(),
      ...(m.api ? { 'sqm.api': m.api } : {}),
      'sqm.sync': m.sync,
      'sqm.reply': m.reply,
    })),
    sqf_lines: draft.fragments.map((f, index) => ({
      ...identity(f.key, f.lineId),
      'sqf.no': String(index + 1),
      'sqf.kind': f.kind,
      ...(f.cond.trim() ? { 'sqf.cond': f.cond.trim() } : {}),
      'sqf.first': String(f.first),
      'sqf.last': String(f.last),
    })),
  };
}

/** 두 범위가 걸치는가 — 떨어져 있거나 하나가 다른 하나 안에 들면 아니다 */
function crosses(a: Fragment, b: Fragment): boolean {
  const apart = a.last < b.first || a.first > b.last;
  const nested =
    (a.first >= b.first && a.last <= b.last) || (b.first >= a.first && b.last <= a.last);
  return !apart && !nested;
}

export function checkSequence(draft: SequenceDraft): Errors {
  const errors: Errors = {};
  if (!draft.title.trim()) errors.title = '이름을 적어 주세요';
  const known = new Set(draft.participants.map((p) => p.key));
  if (!draft.messages.length) errors.messages = '메시지가 하나 이상 있어야 합니다';
  for (const m of draft.messages) {
    if (!known.has(m.from)) errors['from:' + m.key] = '보내는 참여자를 골라 주세요';
    if (!known.has(m.to)) errors['to:' + m.key] = '받는 참여자를 골라 주세요';
    if (!m.text.trim()) errors['text:' + m.key] = '메시지 내용을 적어 주세요';
  }
  draft.fragments.forEach((f, index) => {
    if (!f.kind) errors['kind:' + f.key] = '조각 종류를 골라 주세요';
    if (f.first < 1 || f.last > draft.messages.length || f.first > f.last)
      errors['range:' + f.key] = '처음과 끝 메시지를 차례에 맞게 골라 주세요';
    else if (draft.fragments.slice(0, index).some((other) => crosses(f, other)))
      errors['range:' + f.key] = '조각의 범위가 다른 조각과 걸칩니다';
  });
  return errors;
}

function swap<T>(items: T[], index: number, delta: number): T[] {
  const to = index + delta;
  if (to < 0 || to >= items.length) return items;
  const next = [...items];
  [next[index], next[to]] = [next[to]!, next[index]!];
  return next;
}

export function moveParticipant(draft: SequenceDraft, index: number, delta: number): SequenceDraft {
  return { ...draft, participants: swap(draft.participants, index, delta) };
}

/** 메시지 차례 바꾸기 — 조각은 같은 차례 범위를 그대로 덮는다 */
export function moveMessage(draft: SequenceDraft, index: number, delta: number): SequenceDraft {
  return { ...draft, messages: swap(draft.messages, index, delta) };
}

/** 메시지 빼기 — 조각의 범위가 함께 당겨지고, 덮을 것이 없어진 조각은 빠진다 */
export function removeMessage(draft: SequenceDraft, index: number): SequenceDraft {
  const position = index + 1;
  return {
    ...draft,
    messages: draft.messages.filter((_, i) => i !== index),
    fragments: draft.fragments
      .map((f) => ({
        ...f,
        first: position < f.first ? f.first - 1 : f.first,
        last: position <= f.last ? f.last - 1 : f.last,
      }))
      .filter((f) => f.first <= f.last),
  };
}

export function messagesUsing(draft: SequenceDraft, participantKey: string): number {
  return draft.messages.filter((m) => m.from === participantKey || m.to === participantKey).length;
}

/** 그 조각을 가장 가깝게 감싸는 조각의 차례(없으면 -1) — 범위가 같으면 먼저 적은 쪽이 바깥 */
export function outerOf(fragments: Fragment[], index: number): number {
  const mine = fragments[index]!;
  let found = -1;
  fragments.forEach((other, i) => {
    if (i === index || other.first > mine.first || other.last < mine.last) return;
    const same = other.first === mine.first && other.last === mine.last;
    if (same && i > index) return;
    const current = found < 0 ? null : fragments[found]!;
    if (!current || other.last - other.first <= current.last - current.first) found = i;
  });
  return found;
}

/** 메시지 하나를 덮는 조각들의 이름 — 바깥부터 */
export function fragmentsAt(fragments: Fragment[], position: number): string {
  return fragments
    .filter((f) => f.first <= position && position <= f.last)
    .sort((a, b) => b.last - b.first - (a.last - a.first))
    .map((f) => (f.cond ? `${f.kind} [${f.cond}]` : f.kind))
    .join(' › ');
}

export interface DiagramLayout {
  /** 참여자 차례 → 가로 자리 */
  x: (index: number) => number;
  /** 메시지 차례(1부터)마다 세로 자리 */
  y: number[];
  boxes: { key: string; label: string; x: number; y: number; width: number; height: number }[];
  width: number;
  height: number;
}

export const COLUMN = 180;
const TOP = 56;
const ROW = 40;
const HEADER = 22;

/** 그림의 자리 — 참여자는 같은 간격의 세로줄, 메시지는 차례대로, 조각은 덮는 메시지를 감싸는 상자 */
export function layoutSequence(draft: SequenceDraft): DiagramLayout {
  const x = (index: number) => COLUMN / 2 + index * COLUMN;
  const depth = draft.fragments.map((_, index) => {
    let d = 0;
    for (let at = outerOf(draft.fragments, index); at >= 0; at = outerOf(draft.fragments, at)) d++;
    return d;
  });
  const y: number[] = [];
  const tops = new Map<number, number>();
  const bottoms = new Map<number, number>();
  let at = TOP;
  draft.messages.forEach((_, index) => {
    const position = index + 1;
    // 이 줄에서 열리는 조각의 머리 — 바깥 것부터
    draft.fragments
      .map((f, i) => ({ f, i }))
      .filter(({ f }) => f.first === position)
      .sort((a, b) => depth[a.i]! - depth[b.i]!)
      .forEach(({ i }) => {
        tops.set(i, at);
        at += HEADER;
      });
    at += ROW;
    y.push(at - 12);
    draft.fragments
      .map((f, i) => ({ f, i }))
      .filter(({ f }) => f.last === position)
      .sort((a, b) => depth[b.i]! - depth[a.i]!)
      .forEach(({ i }) => {
        bottoms.set(i, at);
        at += 8;
      });
  });
  const column = new Map(draft.participants.map((p, i) => [p.key, i]));
  const boxes = draft.fragments.flatMap((f, i) => {
    const used = draft.messages
      .slice(f.first - 1, f.last)
      .flatMap((m) => [column.get(m.from), column.get(m.to)])
      .filter((n): n is number => n !== undefined);
    if (!used.length || !tops.has(i) || !bottoms.has(i)) return [];
    const inset = 8 + depth[i]! * 10;
    const left = x(Math.min(...used)) - COLUMN / 2 + inset;
    const right = x(Math.max(...used)) + COLUMN / 2 - inset;
    return [
      {
        key: f.key,
        label: f.cond ? `${f.kind} [${f.cond}]` : f.kind,
        x: left,
        y: tops.get(i)!,
        width: right - left,
        height: bottoms.get(i)! - tops.get(i)!,
      },
    ];
  });
  return {
    x,
    y,
    boxes,
    width: Math.max(1, draft.participants.length) * COLUMN,
    height: at + 12,
  };
}
