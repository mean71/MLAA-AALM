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

/** 그림 한 장에 올리는 작업 수 — 넘으면 다음 장으로 나누고 묶음은 접은 채 연다 */
export const CHUNK = 200;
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
  phaseHead?: { phase: string; label: string; count: number; folded: boolean };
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
      span: null,
      progress: null,
      milestone: false,
      phase,
      phaseHead: { phase, label: phaseLabel(phase || undefined), count, folded: closed },
    });
    if (!closed) out.push(...rows.filter((row) => (row.phase ?? NO_PHASE) === phase));
  }
  return out;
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

/** 읽은 작업 가운데 처음부터 접어 둘 묶음 — 맨 위 묶음 */
export function topGroups(items: readonly WorkItem[]): Set<string> {
  const ids = new Set(items.map((item) => item.id));
  return new Set(
    items
      .filter((item) => hasChildren(item) && !ids.has(parentOf(item) ?? ''))
      .map((item) => item.id),
  );
}

/** 간트의 줄 — 받은 차례(WBS 번호 순) 그대로, 접은 묶음의 하위는 뺀다 */
export function ganttRows(
  items: readonly WorkItem[],
  folded: ReadonlySet<string>,
  today: number,
): GanttRow[] {
  const byId = new Map(items.map((item) => [item.id, item]));
  const ancestors = (item: WorkItem): string[] => {
    const chain: string[] = [];
    let up = parentOf(item);
    while (up && byId.has(up) && !chain.includes(up)) {
      chain.push(up);
      up = parentOf(byId.get(up) as WorkItem);
    }
    return chain;
  };
  const own = new Map<string, Span | null>(items.map((item) => [item.id, spanOf(item)]));
  const below = new Map<string, Span>();
  for (const item of items) {
    const span = own.get(item.id);
    if (!span) continue;
    for (const up of ancestors(item)) {
      const before = below.get(up);
      below.set(up, {
        start: Math.min(before?.start ?? span.start, span.start),
        end: Math.max(before?.end ?? span.end, span.end),
      });
    }
  }
  const rows: GanttRow[] = [];
  for (const item of items) {
    if (ancestors(item).some((up) => folded.has(up))) continue;
    const group = hasChildren(item);
    const span = own.get(item.id) ?? (group ? (below.get(item.id) ?? null) : null);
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

/** 날짜 축 — 막대와 오늘이 모두 들게 앞 3일 · 뒤 7일을 둔다. 막대가 없으면 오늘 둘레 4주 */
export function ganttAxis(
  rows: readonly GanttRow[],
  today: number,
): { from: number; days: number } {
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

/** 네트워크 — 작업은 상자, 의존은 화살표. 앞 작업이 없는 작업이 첫 줄, 그 뒤는 가장 긴 길의 줄 */
export function networkGraph(
  items: readonly WorkItem[],
  members: ReadonlyMap<string, string>,
  open: ReadonlySet<string>,
): {
  layout: GraphLayout;
  nodes: GraphNode[];
  edges: GraphEdge[];
  /** 접은 상자 id → 든 작업 id */
  folded: Map<string, string[]>;
  over: boolean;
  outside: number;
} {
  const { lines, outside } = dependencyLines(items);
  const boxes: GraphNode[] = items.map((item) => ({
    id: item.id,
    key: item.wbs_no ?? item.no,
    label: `${item.wbs_no ?? ''} ${item.title ?? ''}`.trim(),
    kind: item.status,
    sub: item.assignee ? members.get(item.assignee.member_id) || '이름을 읽지 못함' : '담당 없음',
    band: '',
    tone: item.status === '진행 중' ? 'container' : item.status === '완료' ? 'external' : 'plain',
  }));
  const names = new Map(boxes.map((box) => [box.id, box.label]));
  const arrows: GraphEdge[] = lines.map((line, index) => ({
    id: `${line.from}>${line.to}`,
    from: line.from,
    to: line.to,
    number: index + 1,
    label: `${names.get(line.from)} → ${names.get(line.to)} (${line.kinds.join(' · ')})`,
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
    outside,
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
