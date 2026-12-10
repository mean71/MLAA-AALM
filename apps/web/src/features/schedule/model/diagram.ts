import type { WorkItem } from '../../../shared/api/generated/types.gen';
import {
  capNodes,
  flowBands,
  layoutGraph,
  type GraphEdge,
  type GraphLayout,
  type GraphNode,
} from '../../../shared/ui/relation-graph';
import { valuesOf } from '../../foundation/records';
import { hasChildren } from './work';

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
    ...(row.span ? [row.span] : []),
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

/** 작업 사이의 선(앞 작업 → 뒤 작업) — 읽은 작업끼리만. 읽지 않은 앞 작업은 수만 센다 */
export function dependencyLines(items: readonly WorkItem[]): {
  lines: Array<{ from: string; to: string }>;
  outside: number;
} {
  const ids = new Set(items.map((item) => item.id));
  const lines: Array<{ from: string; to: string }> = [];
  let outside = 0;
  for (const item of items)
    for (const before of item.predecessors ?? []) {
      if (ids.has(before.id)) lines.push({ from: before.id, to: item.id });
      else outside += 1;
    }
  return { lines, outside };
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
    label: `${names.get(line.from)} → ${names.get(line.to)}`,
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
