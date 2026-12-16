import type { WorkDependency, WorkItem } from '../../../shared/api/generated/types.gen';
import {
  capNodes,
  flowBands,
  layoutGraph,
  type GraphEdge,
  type GraphLayout,
  type GraphNode,
} from '../../../shared/ui/relation-graph';
import { valuesOf } from '../../foundation/records';
import { hasChildren, PHASES, phaseLabel } from './work';

/** 작업이 이보다 많으면 개요 수준을 「요약 작업」으로 연다 */
export const OUTLINE_OPEN_LIMIT = 200;
/** 네트워크의 상자 수 상한 — 넘으면 선이 없는 작업을 상자 하나로 접는다 */
export const NETWORK_LIMIT = 120;
/** 간트의 날짜 축 상한(일) — 넘는 기간은 축에서 잘린다 */
export const MAX_DAYS = 1100;

const DAY = 86_400_000;

/** 연-월-일 글 → 날 번호(시간대와 무관하게 하루가 밀리지 않는다). 날짜가 아니면 null */
export function dayNumber(value: unknown): number | null {
  if (typeof value !== 'string') return null;
  const found = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  return found ? Math.round(Date.UTC(+found[1], +found[2] - 1, +found[3]) / DAY) : null;
}

/** 오늘의 날 번호 — 보는 사람의 달력 날짜 */
export function todayNumber(now: Date = new Date()): number {
  return Math.round(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / DAY);
}

/** 날 번호 → 달력 날짜(연 · 월 · 일 · 요일) */
export function dayParts(day: number): { year: number; month: number; date: number; week: number } {
  const at = new Date(day * DAY);
  return {
    year: at.getUTCFullYear(),
    month: at.getUTCMonth() + 1,
    date: at.getUTCDate(),
    week: at.getUTCDay(),
  };
}

/** 막대의 기간(첫날 ~ 끝날, 둘 다 든다) */
export interface Span {
  start: number;
  end: number;
}

/** 작업의 계획 기간 — 시작 예정 ~ 마감. 하나만 있으면 그 하루, 둘 다 없으면 null */
export function spanOf(item: WorkItem): Span | null {
  const values = valuesOf(item);
  const start = dayNumber(values['wbs.start_plan']);
  const due = dayNumber(values['wbs.due']);
  if (start === null && due === null) return null;
  const from = start ?? (due as number);
  const to = due ?? (start as number);
  return { start: Math.min(from, to), end: Math.max(from, to) };
}

/**
 * 진한 막대의 기간 — 실제로 착수한 날부터 오늘(끝났으면 끝난 날)까지.
 * 착수 전이면 null. 완료인데 실제 날짜를 읽지 못하면 계획 기간 전부
 */
/**
 * 지연 일수 — 「마감 지남」과 같은 셈: 끝나지 않았고 마감이 지난 작업이면 오늘 − 마감, 아니면 0
 * (마감 지남 표지는 서버가 정한 값을 따르고, 일수만 오늘과 마감에서 센다)
 */
export function lateDays(item: WorkItem, today: number): number {
  if (!item.overdue || item.status === '완료') return 0;
  const due = dayNumber(valuesOf(item)['wbs.due']);
  return due === null ? 0 : Math.max(0, today - due);
}

export function progressOf(item: WorkItem, span: Span | null, today: number): Span | null {
  const start = dayNumber(item.actual_start);
  const end = dayNumber(item.actual_end);
  if (start === null) return item.status === '완료' || end !== null ? span : null;
  const to = end ?? today;
  return { start: Math.min(start, to), end: Math.max(start, to) };
}

/** 간트의 한 줄 */
export interface GanttRow {
  item: WorkItem;
  /** 들여쓰기 깊이 — WBS 번호의 마디 수 */
  depth: number;
  /** 하위 작업이 있는 줄(묶음 머리) */
  group: boolean;
  /** 묶음이 접혔나 */
  folded: boolean;
  /** 그릴 기간 — 묶음은 제 날짜가 없으면 읽은 하위 작업의 기간을 합친 것 */
  span: Span | null;
  /** 진한 막대 — 실제 시작부터 오늘 · 실제 끝까지(계획 기간 밖으로 나갈 수 있다) */
  progress: Span | null;
  milestone: boolean;
  /** 단계 머리줄 — 이 줄은 작업이 아니라 단계다(item은 자리만 채운다) */
  phaseHead?: { phase: string; label: string; count: number; done: number; folded: boolean };
  /** 이 줄이 든 단계(없으면 빔) */
  phase?: string;
}

/** 단계 머리줄의 접기 열쇠 */
export const phaseKey = (phase: string) => `phase:${phase}`;
const NO_PHASE = '';

/**
 * 단계 머리줄을 끼운 간트 줄 — 단계 여섯의 차례대로, 그 아래 받은 차례(WBS 번호 순)의 작업.
 * 작업이 없는 단계는 접힌 머리줄만 남는다. 단계를 적은 작업이 하나도 없으면 머리줄 없이 그대로 돌려준다
 */
export function withPhaseHeads(
  rows: readonly GanttRow[],
  counts: ReadonlyMap<string, number>,
  folded: ReadonlySet<string>,
  spans: ReadonlyMap<string, Span> = new Map(),
  done: ReadonlyMap<string, number> = new Map(),
): GanttRow[] {
  if (![...counts.keys()].some((phase) => phase !== NO_PHASE)) return [...rows];
  const out: GanttRow[] = [];
  const phases: string[] = [...PHASES, ...(counts.has(NO_PHASE) ? [NO_PHASE] : [])];
  for (const phase of phases) {
    const count = counts.get(phase) ?? 0;
    const closed = count === 0 || folded.has(phaseKey(phase));
    out.push({
      item: { id: phaseKey(phase) } as WorkItem,
      depth: 0,
      group: true,
      folded: closed,
      span: spans.get(phase) ?? null,
      progress: null,
      milestone: false,
      phase,
      phaseHead: {
        phase,
        label: phaseLabel(phase || undefined),
        count,
        done: done.get(phase) ?? 0,
        folded: closed,
      },
    });
    if (!closed) out.push(...rows.filter((row) => (row.phase ?? NO_PHASE) === phase));
  }
  return out;
}

/** 단계마다 끝난(상태가 완료인) 작업 수 */
export function phaseDone(items: readonly WorkItem[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const item of items)
    if (item.status === '완료')
      counts.set(item.phase ?? NO_PHASE, (counts.get(item.phase ?? NO_PHASE) ?? 0) + 1);
  return counts;
}

/** 단계마다 읽은 작업 수 */
export function phaseCounts(items: readonly WorkItem[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const item of items)
    counts.set(item.phase ?? NO_PHASE, (counts.get(item.phase ?? NO_PHASE) ?? 0) + 1);
  return counts;
}

const parentOf = (item: WorkItem) => {
  const parent = valuesOf(item)['wbs.parent'];
  return typeof parent === 'string' ? parent : undefined;
};

/** 작업의 조상(가까운 것부터) — 받은 작업 안에서만 */
function ancestorsIn(byId: ReadonlyMap<string, WorkItem>, item: WorkItem): string[] {
  const chain: string[] = [];
  let up = parentOf(item);
  while (up && byId.has(up) && !chain.includes(up)) {
    chain.push(up);
    up = parentOf(byId.get(up) as WorkItem);
  }
  return chain;
}

/** 작업마다 그릴 기간 — 제 날짜가 없는 묶음은 하위 작업의 기간을 합친 것 */
export function rowSpans(items: readonly WorkItem[]): Map<string, Span | null> {
  const byId = new Map(items.map((item) => [item.id, item]));
  const own = new Map<string, Span | null>(items.map((item) => [item.id, spanOf(item)]));
  const below = new Map<string, Span>();
  for (const item of items) {
    const span = own.get(item.id);
    if (!span) continue;
    for (const up of ancestorsIn(byId, item)) {
      const before = below.get(up);
      below.set(up, {
        start: Math.min(before?.start ?? span.start, span.start),
        end: Math.max(before?.end ?? span.end, span.end),
      });
    }
  }
  return new Map(
    items.map((item) => [
      item.id,
      own.get(item.id) ?? (hasChildren(item) ? (below.get(item.id) ?? null) : null),
    ]),
  );
}

/** 개요 수준 — 간트 · 네트워크에 어느 깊이까지 줄을 펼칠지 */
export const OUTLINE_LEVELS = ['단계', '요약 작업', '작업 패키지', '전체'] as const;
export type OutlineLevel = (typeof OUTLINE_LEVELS)[number];

/** 처음 여는 개요 수준 — 작업이 많으면 요약 작업까지만 */
export const firstOutline = (total: number): OutlineLevel =>
  total > OUTLINE_OPEN_LIMIT ? '요약 작업' : '전체';

/** 묶음의 깊이 — 계층 값(요약 1 · 작업 패키지 2), 없으면 WBS 번호의 마디 수 */
function outlineDepth(item: WorkItem): number {
  const level = valuesOf(item)['wbs.level'];
  if (level === '요약') return 1;
  if (level === '작업 패키지') return 2;
  return (item.wbs_no ?? '').split('.').length;
}

/** 개요 수준에 맞춰 접어 둘 묶음 — 고른 깊이부터 아래 묶음은 모두 접는다(「단계」는 단계 머리줄까지 접는다) */
export function outlineFolds(items: readonly WorkItem[], level: OutlineLevel): Set<string> {
  const folds = new Set<string>();
  if (level === '전체') return folds;
  if (level === '단계') for (const phase of [...PHASES, NO_PHASE]) folds.add(phaseKey(phase));
  const from = level === '작업 패키지' ? 2 : 1;
  for (const item of items) if (hasChildren(item) && outlineDepth(item) >= from) folds.add(item.id);
  return folds;
}

/** 기간 창 — 간트의 날짜 축을 어디까지 보일지 */
export const DATE_WINDOWS = ['전체', '오늘 둘레', '다음 마일스톤까지'] as const;
export type DateWindow = (typeof DATE_WINDOWS)[number];
/** 오늘 둘레 — 앞 2주 · 뒤 4주 */
const AROUND_BEFORE = 14;
const AROUND_AFTER = 28;

/** 기간 창의 날 범위 — 「전체」면 없음. 다음 마일스톤이 없으면 오늘 둘레와 같다 */
export function windowRange(
  items: readonly WorkItem[],
  window: DateWindow,
  today: number,
): Span | null {
  if (window === '전체') return null;
  const start = today - AROUND_BEFORE;
  if (window === '오늘 둘레') return { start, end: today + AROUND_AFTER };
  const next = items
    .filter((item) => valuesOf(item)['wbs.level'] === '마일스톤')
    .map((item) => spanOf(item)?.end)
    .filter((end): end is number => end !== undefined && end >= today)
    .sort((a, b) => a - b)[0];
  return { start, end: next === undefined ? today + AROUND_AFTER : next + 3 };
}

/** 간트의 줄 — 받은 차례(WBS 번호 순) 그대로, 접은 묶음의 하위는 뺀다. 묶음의 기간은 spans(없으면 받은 작업)에서 */
export function ganttRows(
  items: readonly WorkItem[],
  folded: ReadonlySet<string>,
  today: number,
  spans: ReadonlyMap<string, Span | null> = rowSpans(items),
): GanttRow[] {
  const byId = new Map(items.map((item) => [item.id, item]));
  const rows: GanttRow[] = [];
  for (const item of items) {
    if (ancestorsIn(byId, item).some((up) => folded.has(up))) continue;
    const group = hasChildren(item);
    const span = spans.get(item.id) ?? null;
    rows.push({
      item,
      depth: Math.max(0, (item.wbs_no ?? '').split('.').length - 1),
      group,
      folded: folded.has(item.id),
      span,
      progress: span && !group ? progressOf(item, span, today) : null,
      milestone: valuesOf(item)['wbs.level'] === '마일스톤',
      phase: item.phase,
    });
  }
  return rows;
}

/** 줄마다 보이지 않는 끝으로 가는 선의 표지 */
export interface RowEdges {
  /** 지금 줄에 없는(거르기 · 기간 창으로 빠진) 앞 작업 */
  before: string[];
  /** 지금 줄에 없는 뒤 작업 */
  after: string[];
  /** 접힌 이 묶음 안의 작업끼리 잇는 선 수 */
  inside: number;
  /** 날짜가 없어 막대 대신 「날짜 없음」 표지에 닿은 선 수 */
  undated: number;
}

/**
 * 잇는 선 하나 — 끝이 접힌 묶음 안이면 그 묶음 줄로 옮겨 잇고, 같은 두 줄을 잇는 의존은 하나로 모은다.
 * 한쪽 줄에 날짜가 없으면 간트는 그리지 않고 「날짜 없음」 표지가 받는다(네트워크는 그린다)
 */
export interface DrawnLine {
  /** 앞 줄 · 뒤 줄의 ID(작업 · 묶음 · 단계 머리줄) */
  from: string;
  to: string;
  kinds: string[];
  /** 모은 의존(앞 작업 → 뒤 작업) */
  deps: Array<{ from: string; to: string }>;
}

/** 의존마다 어디에 보이나 — 합이 의존 수와 같아야 한다(버린 선 0) */
export interface LineTally {
  total: number;
  /** 두 작업 막대 사이 선 */
  drawn: number;
  /** 한쪽이라도 접힌 묶음 · 단계로 옮겨 그린 선 */
  grouped: number;
  /** 한쪽이 빠져 줄 끝 표지에 남은 선 */
  edge: number;
  /** 한쪽이라도 날짜가 없어 「날짜 없음」 표지에 닿은 선 */
  undated: number;
  /** 두 끝이 같은 접힌 묶음 안 */
  inside: number;
  /** 두 끝이 모두 거르기 · 기간 창으로 빠짐 — 화면에 둘 줄이 없다 */
  unseen: number;
}

export interface GanttView {
  rows: GanttRow[];
  lines: DrawnLine[];
  edges: Map<string, RowEdges>;
  tally: LineTally;
  /** 작업이 지금 보이는 줄 — 그 줄 자신, 접혀 있으면 묶음 · 단계 머리줄, 빠졌으면 없음 */
  anchor: (id: string) => string | null;
}

/**
 * 간트에 보일 줄과 선 — 읽은 모든 작업에서 거르기(shown) · 기간 창 · 접기로 줄을 고르고, 의존마다
 * 선 · 묶음으로 옮긴 선 · 줄 끝 표지 · 날짜 없음 표지 · 묶음 안 가운데 하나로 둔다. 버리는 의존은 없다
 */
export function ganttView({
  all,
  shown,
  folded,
  window,
  today,
}: {
  all: readonly WorkItem[];
  /** 거르기에 맞는 작업 — 거르기가 없으면 null */
  shown: ReadonlySet<string> | null;
  folded: ReadonlySet<string>;
  window: Span | null;
  today: number;
}): GanttView {
  const spans = rowSpans(all);
  const inWindow = (item: WorkItem) => {
    const span = spans.get(item.id);
    return !window || !span || (span.end >= window.start && span.start <= window.end);
  };
  const base = all.filter((item) => (!shown || shown.has(item.id)) && inWindow(item));
  const baseById = new Map(base.map((item) => [item.id, item]));
  const phaseSpans = new Map<string, Span>();
  for (const item of base) {
    const span = spans.get(item.id);
    const phase = item.phase ?? NO_PHASE;
    const before = phaseSpans.get(phase);
    if (span)
      phaseSpans.set(phase, {
        start: Math.min(before?.start ?? span.start, span.start),
        end: Math.max(before?.end ?? span.end, span.end),
      });
  }
  const rows = withPhaseHeads(
    ganttRows(base, folded, today, spans),
    phaseCounts(base),
    folded,
    phaseSpans,
    phaseDone(base),
  );
  const byRow = new Map(rows.map((row) => [row.item.id, row]));
  const anchor = (id: string): string | null => {
    if (byRow.has(id)) return id;
    const item = baseById.get(id);
    if (!item) return null;
    const up = ancestorsIn(baseById, item)
      .reverse()
      .find((at) => byRow.has(at));
    if (up) return up;
    const head = phaseKey(item.phase ?? NO_PHASE);
    return byRow.has(head) ? head : null;
  };
  const edges = new Map<string, RowEdges>();
  const mark = (row: string) => {
    const found = edges.get(row);
    if (found) return found;
    const fresh: RowEdges = { before: [], after: [], inside: 0, undated: 0 };
    edges.set(row, fresh);
    return fresh;
  };
  const tally: LineTally = {
    total: 0,
    drawn: 0,
    grouped: 0,
    edge: 0,
    undated: 0,
    inside: 0,
    unseen: 0,
  };
  const lines = new Map<string, DrawnLine>();
  for (const item of all)
    for (const before of item.predecessors ?? []) {
      tally.total += 1;
      const from = anchor(before.id);
      const to = anchor(item.id);
      if (!from && !to) tally.unseen += 1;
      else if (!from || !to) {
        const list = from ? mark(from).after : mark(to as string).before;
        const other = from ? item.id : before.id;
        if (!list.includes(other)) list.push(other);
        tally.edge += 1;
      } else if (from === to) {
        mark(from).inside += 1;
        tally.inside += 1;
      } else {
        // 날짜가 없는 줄은 간트에 막대가 없어 「날짜 없음」 표지가 받는다 — 네트워크는 그대로 화살표를 그린다
        if (!byRow.get(from)?.span || !byRow.get(to)?.span) {
          for (const row of [from, to]) if (!byRow.get(row)?.span) mark(row).undated += 1;
          tally.undated += 1;
        } else if (from === before.id && to === item.id) tally.drawn += 1;
        else tally.grouped += 1;
        const key = `${from}>${to}`;
        const line = lines.get(key);
        if (line) {
          if (!line.kinds.includes(before.kind)) line.kinds.push(before.kind);
          line.deps.push({ from: before.id, to: item.id });
        } else
          lines.set(key, {
            from,
            to,
            kinds: [before.kind],
            deps: [{ from: before.id, to: item.id }],
          });
      }
    }
  return { rows, lines: [...lines.values()], edges, tally, anchor };
}

/** 날짜 축 — 막대와 오늘이 모두 들게 앞 3일 · 뒤 7일을 둔다. 막대가 없으면 오늘 둘레 4주 */
export function ganttAxis(
  rows: readonly GanttRow[],
  today: number,
  window: Span | null = null,
): { from: number; days: number } {
  if (window)
    return { from: window.start, days: Math.min(MAX_DAYS, window.end - window.start + 1) };
  const spans = rows.flatMap((row) => [
    ...(row.span && !row.phaseHead ? [row.span] : []),
    ...(row.progress ? [row.progress] : []),
  ]);
  if (!spans.length) return { from: today - 7, days: 28 };
  const from = Math.min(today, ...spans.map((span) => span.start)) - 3;
  const to = Math.max(today, ...spans.map((span) => span.end)) + 7;
  return { from, days: Math.min(MAX_DAYS, to - from + 1) };
}

/** 날짜 축의 달 마디 — 달마다 며칠이 축에 드는가 */
export function axisMonths(from: number, days: number): Array<{ label: string; days: number }> {
  const months: Array<{ label: string; days: number }> = [];
  for (let day = from; day < from + days; day += 1) {
    const { year, month } = dayParts(day);
    const label = `${year}년 ${month}월`;
    const last = months[months.length - 1];
    if (last?.label === label) last.days += 1;
    else months.push({ label, days: 1 });
  }
  return months;
}

/** 작업 사이의 선 하나 — 같은 두 작업을 잇는 의존이 여럿이면 종류를 모아 선 하나로 그린다 */
export interface DependencyLine {
  from: string;
  to: string;
  kinds: string[];
}

/** 작업 사이의 선(앞 작업 → 뒤 작업) — 읽은 작업끼리만. 읽지 않은 앞 작업은 수만 센다 */
export function dependencyLines(items: readonly WorkItem[]): {
  lines: DependencyLine[];
  outside: number;
} {
  const ids = new Set(items.map((item) => item.id));
  const found = new Map<string, DependencyLine>();
  let outside = 0;
  for (const item of items)
    for (const before of item.predecessors ?? []) {
      if (!ids.has(before.id)) {
        outside += 1;
        continue;
      }
      const key = `${before.id}>${item.id}`;
      const line = found.get(key);
      if (line) line.kinds.push(before.kind);
      else found.set(key, { from: before.id, to: item.id, kinds: [before.kind] });
    }
  return { lines: [...found.values()], outside };
}

/** 선의 모양을 정하는 종류 — 실행 선행이 하나라도 있으면 실선 */
export function lineKind(line: Pick<DependencyLine, 'kinds'>): string {
  return (
    ['실행 선행', '산출물 의존', '검증 의존'].find((kind) => line.kinds.includes(kind)) ??
    '실행 선행'
  );
}

/**
 * 임계 경로 — 끝 날짜를 정하는 가장 긴 줄기. 기간이 있는 작업만 세고, 앞 작업의 줄기에 제 기간(일)을 더해
 * 가장 긴 것을 고른다(길이가 같으면 늦게 끝나는 쪽). 선이 하나도 없으면 빈 집합
 */
export function criticalPath(
  items: readonly WorkItem[],
  lines: readonly DependencyLine[],
): Set<string> {
  const spans = new Map<string, Span>();
  for (const item of items) {
    const span = hasChildren(item) ? null : spanOf(item);
    if (span) spans.set(item.id, span);
  }
  const before = new Map<string, string[]>();
  for (const line of lines)
    if (spans.has(line.from) && spans.has(line.to))
      before.set(line.to, [...(before.get(line.to) ?? []), line.from]);
  if (!before.size) return new Set();
  const length = new Map<string, number>();
  const via = new Map<string, string>();
  const walking = new Set<string>();
  const measure = (id: string): number => {
    const known = length.get(id);
    if (known !== undefined) return known;
    if (walking.has(id)) return 0;
    walking.add(id);
    const span = spans.get(id) as Span;
    let best = 0;
    for (const prev of before.get(id) ?? []) {
      const reach = measure(prev);
      if (reach > best) {
        best = reach;
        via.set(id, prev);
      }
    }
    walking.delete(id);
    const total = best + (span.end - span.start + 1);
    length.set(id, total);
    return total;
  };
  let last: string | undefined;
  for (const id of spans.keys()) {
    const total = measure(id);
    if (!before.has(id) && ![...before.values()].some((list) => list.includes(id))) continue;
    const lead = last === undefined ? -1 : (length.get(last) as number);
    if (
      total > lead ||
      (total === lead && (spans.get(id) as Span).end > (spans.get(last as string) as Span).end)
    )
      last = id;
  }
  const path = new Set<string>();
  while (last && !path.has(last)) {
    path.add(last);
    last = via.get(last);
  }
  return path;
}

/** 임계 경로의 작업과 의존으로 이어졌는데 날짜가 없어 셈에 들지 못한 작업 수 — 있으면 경로 셈이 덜 된 것 */
export function undatedNearPath(items: readonly WorkItem[], path: ReadonlySet<string>): number {
  if (!path.size) return 0;
  const undated = new Set(
    items.filter((item) => !hasChildren(item) && !spanOf(item)).map((item) => item.id),
  );
  const near = new Set<string>();
  for (const item of items)
    for (const before of item.predecessors ?? []) {
      if (path.has(before.id) && undated.has(item.id)) near.add(item.id);
      if (path.has(item.id) && undated.has(before.id)) near.add(before.id);
    }
  return near.size;
}

/**
 * 네트워크 — 간트와 같은 줄(개요 수준 · 거르기 · 접기)을 상자로, 같은 선을 화살표로 그린다.
 * 앞 작업이 없는 상자가 첫 줄, 그 뒤는 가장 긴 길의 줄. 상자가 상한을 넘으면 선이 없는 상자를 하나로 접는다
 */
export function networkGraph(
  rows: readonly GanttRow[],
  lines: readonly DrawnLine[],
  members: ReadonlyMap<string, string>,
  open: ReadonlySet<string>,
): {
  layout: GraphLayout;
  nodes: GraphNode[];
  edges: GraphEdge[];
  /** 접은 상자 id → 든 작업 id */
  folded: Map<string, string[]>;
  over: boolean;
} {
  // 펼친 단계 · 빈 단계의 머리줄은 상자가 아니다 — 접힌 단계만 상자 하나
  const shown = rows.filter(
    (row) => !row.phaseHead || (row.phaseHead.folded && row.phaseHead.count),
  );
  const boxes: GraphNode[] = shown.map(({ item, phaseHead, folded }) =>
    phaseHead
      ? {
          id: item.id,
          key: phaseHead.label,
          label: `단계 ${phaseHead.label}`,
          kind: `작업 ${phaseHead.count}건`,
          sub: '접힌 단계',
          band: '',
          tone: 'plain',
        }
      : {
          id: item.id,
          key: item.wbs_no ?? item.no,
          label: `${item.wbs_no ?? ''} ${item.title ?? ''}`.trim(),
          kind: item.status,
          sub:
            (item.assignee
              ? members.get(item.assignee.member_id) || '이름을 읽지 못함'
              : '담당 없음') + (folded ? ' · 접힌 묶음' : ''),
          band: '',
          tone:
            item.status === '진행 중' ? 'container' : item.status === '완료' ? 'external' : 'plain',
        },
  );
  const names = new Map(boxes.map((box) => [box.id, box.label]));
  const arrows: GraphEdge[] = lines.map((line, index) => ({
    id: `${line.from}>${line.to}`,
    from: line.from,
    to: line.to,
    number: index + 1,
    label: `${names.get(line.from)} → ${names.get(line.to)} (${line.kinds.join(' · ')}${line.deps.length > 1 ? ` · 의존 ${line.deps.length}` : ''})`,
    ...(lineKind(line) === '실행 선행'
      ? {}
      : { short: lineKind(line).replace(' 의존', ''), marks: { dashed: true } }),
  }));
  const capped = capNodes(boxes, arrows, NETWORK_LIMIT, { open });
  const flow = flowBands(capped.nodes, capped.edges, (layer) =>
    layer === 0 ? '앞 작업 없음' : `앞 작업 ${layer}겹`,
  );
  const layout = layoutGraph(flow.nodes, capped.edges, flow.bands, {
    orientation: 'columns',
    wrap: 12,
    back: flow.back,
  });
  return {
    layout,
    nodes: flow.nodes,
    edges: capped.edges,
    folded: capped.folded,
    over: capped.over,
  };
}

/** 작업 하나의 앞뒤 그림에서 가운데 상자 — 그 작업 자신 */
export interface NeighborSelf {
  id: string;
  no: string;
  title: string;
  status: string;
}

/**
 * 작업 하나의 앞뒤 — 앞 작업 · 이 작업 · 뒤 작업 세 줄. 같은 두 작업을 잇는 의존이 여럿이면 종류를 모아 선 하나로 그린다.
 * 끊은 의존은 그리지 않는다
 */
export function neighborGraph(
  self: NeighborSelf,
  rows: readonly WorkDependency[],
): { layout: GraphLayout; nodes: GraphNode[]; edges: GraphEdge[]; before: number; after: number } {
  const live = rows.filter((row) => !row.ended_at);
  const boxes = new Map<string, GraphNode>();
  const lines = new Map<string, DependencyLine>();
  boxes.set(self.id, {
    id: self.id,
    key: self.no,
    label: `${self.no} ${self.title}`.trim(),
    kind: self.status,
    sub: '이 작업',
    band: 'self',
    tone: 'container',
  });
  const join = (from: string, to: string, kind: string) => {
    const key = `${from}>${to}`;
    const line = lines.get(key);
    if (line) line.kinds.push(kind);
    else lines.set(key, { from, to, kinds: [kind] });
  };
  for (const row of live) {
    if (row.after.id === self.id && row.before.id !== self.id) {
      boxes.set(row.before.id, {
        id: row.before.id,
        key: row.before.no,
        label: `${row.before.no} ${row.before_name ?? ''}`.trim(),
        kind: row.before_done ? '완료' : '끝나지 않음',
        band: 'before',
        tone: row.before_done ? 'external' : 'plain',
      });
      join(row.before.id, self.id, row.kind);
    } else if (row.before.id === self.id && row.after.id !== self.id) {
      if (!boxes.has(row.after.id))
        boxes.set(row.after.id, {
          id: row.after.id,
          key: row.after.no,
          label: `${row.after.no} ${row.after_name ?? ''}`.trim(),
          kind: row.after_status ?? '상태를 읽지 못함',
          band: 'after',
          tone: row.after_status === '완료' ? 'external' : 'plain',
        });
      join(self.id, row.after.id, row.kind);
    }
  }
  const nodes = [...boxes.values()];
  const names = new Map(nodes.map((box) => [box.id, box.label]));
  const edges: GraphEdge[] = [...lines.values()].map((line, index) => ({
    id: `${line.from}>${line.to}`,
    from: line.from,
    to: line.to,
    number: index + 1,
    label: `${names.get(line.from)} → ${names.get(line.to)} (${line.kinds.join(' · ')})`,
    ...(lineKind(line) === '실행 선행'
      ? {}
      : { short: lineKind(line).replace(' 의존', ''), marks: { dashed: true } }),
  }));
  const before = nodes.filter((box) => box.band === 'before').length;
  const after = nodes.filter((box) => box.band === 'after').length;
  const bands = [
    { id: 'before', label: `앞 작업 ${before}` },
    { id: 'self', label: '이 작업' },
    { id: 'after', label: `뒤 작업 ${after}` },
  ].filter((band) => band.id === 'self' || nodes.some((box) => box.band === band.id));
  const layout = layoutGraph(nodes, edges, bands, { orientation: 'columns', wrap: 12 });
  return { layout, nodes, edges, before, after };
}
