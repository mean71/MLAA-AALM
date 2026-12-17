import { useEffect, useId, useRef, useState, type ReactNode, type UIEvent } from 'react';
import { createPortal } from 'react-dom';

import { formatDay } from '../../../shared/lib/when';
import { cn } from '../../../shared/lib/cn';
import { StatusBadge, type StatusTone } from '../../../shared/ui/base/status-badge';
import { valuesOf } from '../../foundation/records';
import {
  axisMonths,
  dayParts,
  ganttAxis,
  lateDays,
  lineKind,
  type DrawnLine,
  type GanttRow,
  type RowEdges,
  type Span,
} from '../model/diagram';
import { dayIso, PHASES, phaseLabel, statusTone } from '../model/work';

/** 줄 높이 · 날짜 머리 높이 — 디자인 시스템 시간선(size.timeline.row · head) */
const ROW = 22;
const HEAD = 44;
/** 확대 단계마다 하루 · 한 주의 칸 너비 — 가운데(처음) 단계가 size.timeline.day 18 */
const DAY_WIDTHS = [8, 12, 18, 26, 36] as const;
const WEEK_WIDTHS = [28, 42, 56, 84, 112] as const;
/** 보이는 줄 위아래로 더 그려 두는 줄 수 — 밀 때 빈 곳이 덜 보이게 */
const OVERSCAN = 12;

/** 눈금 — 한 칸이 하루인지 한 주인지 */
export const SCALES = ['주', '일'] as const;
export type Scale = (typeof SCALES)[number];
/** 막대 색이 뜻하는 것 */
export const LENSES = ['담당', '상태', '단계'] as const;
export type Lens = (typeof LENSES)[number];

/** 상태 색 — 상태 표지와 같은 톤 */
const TONE_COLOR: Record<StatusTone, string> = {
  neutral: 'var(--color-tone-neutral-fg)',
  info: 'var(--color-tone-info-fg)',
  progress: 'var(--color-tone-progress-fg)',
  success: 'var(--color-tone-success-fg)',
  warning: 'var(--color-tone-warning-fg)',
  danger: 'var(--color-tone-danger-fg)',
};

/** 단계 색 — 단계 여섯마다 하나. 단계 머리줄의 띠 · 줄 왼쪽 끝의 띠 · 막대 색 「단계」가 같은 색을 쓴다 */
export const PHASE_COLORS: Record<(typeof PHASES)[number], string> = {
  '기획·요구': 'var(--mlaa-color-phase-1)',
  설계: 'var(--mlaa-color-phase-2)',
  개발: 'var(--mlaa-color-phase-3)',
  시험: 'var(--mlaa-color-phase-4)',
  '배포·운영': 'var(--mlaa-color-phase-5)',
  관리: 'var(--mlaa-color-phase-6)',
};
const NO_COLOR = 'var(--color-surface-border-strong)';
export const phaseColor = (phase: string | undefined) =>
  (phase && PHASE_COLORS[phase as keyof typeof PHASE_COLORS]) || NO_COLOR;

/** 담당 색 — 프로젝트 구성원 차례대로 분류 색(color.category 1 ~ 10)을 돌려 쓴다 */
const ASSIGNEE_COLORS = [
  'var(--mlaa-color-category-1)',
  'var(--mlaa-color-category-2)',
  'var(--mlaa-color-category-3)',
  'var(--mlaa-color-category-4)',
  'var(--mlaa-color-category-5)',
  'var(--mlaa-color-category-6)',
  'var(--mlaa-color-category-7)',
  'var(--mlaa-color-category-8)',
  'var(--mlaa-color-category-9)',
  'var(--mlaa-color-category-10)',
] as const;
/** 도구줄의 정사각 아이콘 단추(size.control.sm) */
const ICON_BUTTON =
  'inline-flex size-[var(--mlaa-size-control-sm)] items-center justify-center rounded-sm text-md font-semibold text-text-strong hover:bg-state-hover disabled:opacity-40 disabled:hover:bg-transparent';

/** 선의 모양 — 의존 종류마다 다르다(색만으로 가르지 않는다) */
const LINE_DASH: Record<string, string | undefined> = {
  '실행 선행': undefined,
  '산출물 의존': '6 3',
  '검증 의존': '1.5 3',
};
const CRITICAL = 'var(--color-tone-danger-fg)';

const day = (value: unknown) => formatDay(dayIso(value)) || '미정';

/** 줄의 읽어 주는 이름 — 번호 · 이름 · 기간 · 상태 */
/** 아직 손대지 않은 상태 — 막대 테두리를 점선으로 */
const WAITING = new Set(['준비 안 됨', '다음 예정']);

/** 줄 · 막대의 읽는 이름 — 번호 이름 · 기간 · 담당 · 상태(owner: undefined = 담당을 읽지 않음, '' = 담당 없음) */
function rowLabel(row: GanttRow, owner?: string, late = 0): string {
  const values = valuesOf(row.item);
  const actual =
    (row.item.actual_start ? ` · 실제 시작 ${formatDay(row.item.actual_start)}` : '') +
    (row.item.actual_end ? ` · 실제 끝 ${formatDay(row.item.actual_end)}` : '');
  return `${row.item.wbs_no ?? ''} ${row.item.title ?? ''} · 시작 예정 ${day(values['wbs.start_plan'])} · 마감 ${day(values['wbs.due'])}${actual}${owner === undefined ? '' : owner ? ` · 담당 ${owner}` : ' · 담당 없음'} · ${row.item.status}${late ? ` · 지연 ${late}일` : ''}`;
}

/** 줄 끝 표지의 글 — 보이지 않는 앞 작업 · 뒤 작업의 수 */
export function edgeText(edges: Pick<RowEdges, 'before' | 'after'>): string {
  return [
    edges.before.length ? `앞 작업 ${edges.before.length}` : '',
    edges.after.length ? `뒤 작업 ${edges.after.length}` : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

/** 스크롤 상자의 지금 자리와 크기 — 크기를 못 재면(시험 환경) 화면 하나쯤으로 본다 */
function useViewport() {
  const box = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState({ top: 0, height: 0, width: 0 });
  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const measure = () =>
      setAt({
        top: element.scrollTop,
        height: element.clientHeight,
        width: element.clientWidth,
      });
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const onScroll = (event: UIEvent<HTMLDivElement>) => {
    const element = event.currentTarget;
    if (element.scrollTop !== at.top)
      setAt({ top: element.scrollTop, height: element.clientHeight, width: element.clientWidth });
  };
  return { box, top: at.top, height: at.height || 800, width: at.width || 1200, onScroll };
}

/**
 * 간트(읽기) — 왼쪽은 작업(단계 머리줄 · 묶음 머리 · 작업 줄), 오른쪽은 날짜 축의 막대.
 * 연한 막대는 계획, 진한 막대는 실제(착수한 날 ~ 오늘 또는 끝난 날). 줄이 많아도 화면에 든 줄만 그린다.
 * 접힌 묶음 안의 작업으로 가는 선은 그 묶음 막대에, 지금 줄에 없는 작업으로 가는 선은 줄 끝 표지에 남는다
 */
export function WorkGantt({
  rows,
  lines,
  edges,
  critical,
  hotRows,
  window,
  scale,
  lens,
  members,
  mineId,
  selectedId,
  onSelect,
  onFold,
  onReveal,
  today,
  emptyText,
  toolSlot,
  lensPicker,
  scalePicker,
}: {
  rows: readonly GanttRow[];
  lines: readonly DrawnLine[];
  /** 줄마다 보이지 않는 끝으로 가는 선의 표지 */
  edges: ReadonlyMap<string, RowEdges>;
  /** 임계 경로에 든 작업 — 켰을 때만(끄면 없음) */
  critical?: ReadonlySet<string>;
  /** 임계 경로를 붉게 보일 줄 — 그 작업의 줄, 접혀 있으면 묶음 줄 */
  hotRows?: ReadonlySet<string>;
  /** 기간 창 — 없으면 줄 전부가 드는 축 */
  window: Span | null;
  scale: Scale;
  lens: Lens;
  members: ReadonlyMap<string, string>;
  /** 내 담당을 도드라지게 — 내 구성원 ID(끄면 없음) */
  mineId?: string;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onFold: (id: string) => void;
  /** 줄 끝 표지를 누름 — 그 줄에서 보이지 않는 앞 · 뒤 작업 */
  onReveal: (row: string) => void;
  today: number;
  /** 그릴 작업이 없을 때의 글 */
  emptyText: string;
  /** 화면 도구줄의 자리 — 있으면 크기 · 오늘로 · 범례를 그 한 줄에 놓는다 */
  toolSlot?: HTMLElement | null;
  /** 범례를 펼친 곳에 놓을 막대 색 고르기 */
  lensPicker?: ReactNode;
  /** 확대 묶음 끝에 놓을 눈금 고르기(주 · 일) */
  scalePicker?: ReactNode;
}) {
  const [step, setStep] = useState(2);
  const weekly = scale === '주';
  const cell = weekly ? WEEK_WIDTHS[step] : DAY_WIDTHS[step];
  const width = weekly ? cell / 7 : cell;
  const view = useViewport();
  const arrowId = `gantt-arrow-${useId().replace(/:/g, '')}`;
  const base = ganttAxis(rows, today, window);
  // 주 눈금은 월요일부터 7일씩 끊는다
  const shift = weekly ? (dayParts(base.from).week + 6) % 7 : 0;
  const axis = {
    from: base.from - shift,
    days: weekly ? Math.ceil((base.days + shift) / 7) * 7 : base.days,
  };
  const months = axisMonths(axis.from, axis.days);
  const index = new Map(rows.map((row, at) => [row.item.id, at]));
  const lead = Math.round(Math.min(400, Math.max(160, view.width * 0.4)));
  const left = (dayNo: number) => (dayNo - axis.from) * width;
  // 오늘 자리로 — 날짜 칸의 앞 1/4쯤에 오늘 세로선이 오게
  const toToday = () => {
    const element = view.box.current;
    if (element) element.scrollLeft = Math.max(0, left(today) - (view.width - lead) / 4);
  };
  // 처음 열 때(그리고 눈금 · 기간 창을 바꿀 때) 오늘이 축 안이면 오늘 자리로 민다 — 오늘 세로선이 보이게
  const opened = useRef('');
  const openKey = `${scale}|${axis.from}|${axis.days}`;
  useEffect(() => {
    if (opened.current === openKey || rows.length === 0) return;
    opened.current = openKey;
    if (today >= axis.from && today < axis.from + axis.days) toToday();
  });
  const dim = (row: GanttRow) => !!mineId && row.item.assignee?.member_id !== mineId;
  const memberIds = [...members.keys()].sort();
  const assigneeColor = (id: string) =>
    ASSIGNEE_COLORS[Math.max(0, memberIds.indexOf(id)) % ASSIGNEE_COLORS.length];
  const barColor = (row: GanttRow) => {
    if (lens === '상태') return TONE_COLOR[statusTone(row.item.status)];
    if (lens === '단계') return phaseColor(row.phase);
    return row.item.assignee
      ? assigneeColor(row.item.assignee.member_id)
      : 'var(--color-text-subtle)';
  };

  // 화면에 든 줄과 그 둘레만 그린다
  const first = Math.max(0, Math.floor((view.top - HEAD) / ROW) - OVERSCAN);
  const last = Math.min(rows.length, Math.ceil((view.top + view.height) / ROW) + OVERSCAN);
  const shown = rows.slice(first, last);
  const paths = lines.flatMap((line) => {
    const fromAt = index.get(line.from);
    const toAt = index.get(line.to);
    if (fromAt === undefined || toAt === undefined) return [];
    if (Math.max(fromAt, toAt) < first || Math.min(fromAt, toAt) >= last) return [];
    const from = rows[fromAt];
    const to = rows[toAt];
    if (!from.span || !to.span) return [];
    const x1 = left(from.span.end + 1);
    const y1 = fromAt * ROW + ROW / 2;
    const x2 = left(to.span.start);
    const y2 = toAt * ROW + ROW / 2;
    // 묶음 · 단계 줄끼리 기간이 겹치면(뒤 줄이 앞 줄 끝보다 먼저 시작) 끝에서 꺾지 않고 뒤 줄 시작 바로 앞에서
    // 세로로 잇는다 — 묶음 끝이 모두 오늘 둘레에 모여도 선은 뒤 줄 시작마다 흩어진다
    const summary = !!(from.group || from.phaseHead || to.group || to.phaseHead);
    const tie = summary && x2 < x1 + 9;
    const xs = tie ? Math.max(0, x2 - 8) : x1 + 5;
    return [
      {
        key: `${line.from}>${line.to}`,
        d: tie ? `M${xs} ${y1}V${y2}H${x2}` : `M${x1} ${y1}h5V${y2}H${Math.max(x2, x1 + 9)}`,
        dash: LINE_DASH[lineKind(line)],
        hot: !!critical && line.deps.some((dep) => critical.has(dep.from) && critical.has(dep.to)),
        many: line.deps.length,
        mid: { x: xs + 3, y: (y1 + y2) / 2 },
      },
    ];
  });
  const items = rows.filter((row) => !row.phaseHead);
  const legend =
    lens === '단계'
      ? PHASES.map((phase) => ({ key: phase, label: phaseLabel(phase), color: phaseColor(phase) }))
      : lens === '상태'
        ? [...new Set(items.map((row) => row.item.status))].map((status) => ({
            key: status,
            label: status,
            color: TONE_COLOR[statusTone(status)],
          }))
        : [
            ...new Set(
              items.flatMap((row) => (row.item.assignee ? [row.item.assignee.member_id] : [])),
            ),
          ].map((id) => ({
            key: id,
            label: members.get(id) || '이름을 읽지 못함',
            color: assigneeColor(id),
          }));

  const tools = (
    <div className="flex flex-wrap items-center gap-2" role="toolbar" aria-label="간트 보기 크기">
      <span className="inline-flex h-[var(--mlaa-size-control-md)] items-center gap-px rounded-sm border border-surface-border bg-surface-raised p-px">
        <button
          type="button"
          data-design-id="PG-SCH-01:b-zout"
          aria-label="축소"
          title="축소"
          className={ICON_BUTTON}
          disabled={step === 0}
          onClick={() => setStep((before) => Math.max(0, before - 1))}
        >
          <span aria-hidden="true">−</span>
        </button>
        <button
          type="button"
          data-design-id="PG-SCH-01:b-zin"
          aria-label="확대"
          title="확대"
          className={ICON_BUTTON}
          disabled={step === DAY_WIDTHS.length - 1}
          onClick={() => setStep((before) => Math.min(DAY_WIDTHS.length - 1, before + 1))}
        >
          <span aria-hidden="true">＋</span>
        </button>
        <button
          type="button"
          data-design-id="PG-SCH-01:b-today"
          aria-label="오늘로"
          title="오늘로"
          className={ICON_BUTTON}
          onClick={toToday}
        >
          <span aria-hidden="true">◎</span>
        </button>
        {scalePicker}
      </span>
      <details data-design-id="PG-SCH-01:key" className="relative text-md text-text-muted">
        <summary className="inline-flex h-[var(--mlaa-size-control-md)] cursor-pointer items-center rounded-sm border border-surface-border px-2.5 font-semibold text-text-strong hover:bg-state-hover">
          범례
        </summary>
        <div className="absolute right-0 z-dropdown mt-1 grid w-[min(36rem,80vw)] gap-2 rounded-md border border-surface-border bg-surface-popover p-3 shadow-md">
          {lensPicker}
          <p>
            연한 막대는 계획(시작 예정 ~ 마감), 진한 막대는 실제 — 착수한 날부터 오늘까지, 끝났으면
            끝난 날까지입니다. 진한 막대가 연한 막대 밖으로 나가면 계획보다 일찍 시작했거나 늦게
            끝난 것입니다. 막대 색은 「막대 색」에서 고른 것(담당 · 상태 · 단계)이고 색마다 뜻은
            간트 아래에 있습니다. 붉은 테두리는 마감 지남(마감 뒤 오늘까지 빗금 · 「지연 n일」),
            마름모는 마일스톤, 가는 막대는 묶음(하위 작업의 기간), 세로 선은 오늘, 화살표는 앞 작업
            → 뒤 작업입니다. 화살표의 실선은 실행 선행, 긴 점선은 산출물 의존, 짧은 점선은 검증
            의존입니다. 접힌 묶음 안의 작업으로 가는 화살표는 그 묶음 막대에 닿고, 여러 의존을 모은
            화살표는 굵고 옆에 수가 붙습니다. 지금 줄에 없는 작업(거르기 · 기간 창으로 빠짐)으로
            가는 의존은 줄의 「앞 작업 n · 뒤 작업 n」 표지로 남고, 누르면 그 작업들을 고를 수
            있습니다. 단계 머리줄과 줄 왼쪽 끝의 띠 색은 단계이고, 임계 경로를 켜면 끝 날짜를 정하는
            가장 긴 줄기의 막대와 화살표가 붉고 굵게 보입니다. 날짜는 줄을 고른 뒤 옆 상자에서
            고칩니다.
          </p>
        </div>
      </details>
    </div>
  );

  return (
    <figure data-design-id="PG-SCH-01:d-gantt" className="m-0 flex min-w-0 flex-col gap-2">
      <figcaption className="sr-only">
        간트 — 줄 {rows.length}. 같은 내용은 보기 「표」에서 표로 읽습니다
      </figcaption>
      {toolSlot ? createPortal(tools, toolSlot) : tools}
      {rows.length ? (
        <div
          ref={view.box}
          onScroll={view.onScroll}
          role="group"
          aria-label="간트 — 위아래 · 좌우로 밀어 봅니다"
          tabIndex={0}
          className="relative max-h-[calc(100dvh-16rem)] min-h-80 overflow-auto rounded-md border border-surface-border bg-surface-raised"
        >
          <div
            className="relative"
            style={{ width: lead + axis.days * width, height: HEAD + rows.length * ROW }}
          >
            <div className="sticky top-0 z-20 flex" style={{ height: HEAD }}>
              <div
                style={{ width: lead }}
                className="sticky left-0 z-10 flex shrink-0 items-end border-r border-b border-surface-border bg-surface-raised px-2 pb-1 text-sm font-semibold text-text-muted"
              >
                작업 · 상태 · 담당
              </div>
              <div
                aria-hidden="true"
                className="shrink-0 border-b border-surface-border bg-surface-raised text-sm text-text-muted"
                style={{ width: axis.days * width }}
              >
                <div className="relative flex h-1/2 leading-[22px]">
                  {months.map((month) => (
                    <span
                      key={month.label}
                      style={{ width: month.days * width }}
                      className="shrink-0 truncate border-r border-surface-border px-1 font-semibold"
                    >
                      {month.days * width >= 56 ? month.label : ''}
                    </span>
                  ))}
                  {today >= axis.from && today < axis.from + axis.days ? (
                    <span
                      className="absolute top-1 -translate-x-1/2 rounded-sm bg-brand-primary px-1 text-sm leading-4 font-semibold text-brand-on-primary"
                      style={{ left: left(today) + width / 2 }}
                    >
                      오늘
                    </span>
                  ) : null}
                </div>
                <div className="flex h-1/2">
                  {weekly
                    ? Array.from({ length: axis.days / 7 }, (_, at) => {
                        const parts = dayParts(axis.from + at * 7);
                        return (
                          <span
                            key={at}
                            style={{ width: cell }}
                            className="shrink-0 border-r border-surface-border text-center font-mono leading-[22px]"
                          >
                            {parts.month}/{parts.date}
                          </span>
                        );
                      })
                    : Array.from({ length: axis.days }, (_, at) => {
                        const parts = dayParts(axis.from + at);
                        const weekend = parts.week === 0 || parts.week === 6;
                        const now = axis.from + at === today;
                        return (
                          <span
                            key={at}
                            style={{ width }}
                            className={cn(
                              'shrink-0 text-center font-mono leading-[22px]',
                              weekend && 'bg-surface-sunken',
                              now && 'font-bold text-text-strong',
                            )}
                          >
                            {width >= 16 || parts.week === 1 ? parts.date : ''}
                          </span>
                        );
                      })}
                </div>
              </div>
            </div>
            {weekly ? null : (
              <div
                aria-hidden="true"
                data-design-id="PG-SCH-01:now"
                className="pointer-events-none absolute bottom-0"
                style={{
                  top: HEAD,
                  left: lead,
                  width: axis.days * width,
                  // 첫날의 요일만큼 당겨 월요일에 맞춘다 — 토 · 일 두 칸을 칠함
                  backgroundImage: `repeating-linear-gradient(to right, transparent 0 ${5 * width}px, var(--color-surface-sunken) ${5 * width}px ${7 * width}px)`,
                  backgroundPositionX: -((dayParts(axis.from).week + 6) % 7) * width,
                  opacity: 0.6,
                }}
              />
            )}
            {shown.map((row, offset) => (
              <GanttLine
                key={row.item.id}
                row={row}
                top={HEAD + (first + offset) * ROW}
                lead={lead}
                width={width}
                left={left}
                color={barColor(row)}
                hot={!!hotRows?.has(row.item.id)}
                dim={dim(row)}
                edges={edges.get(row.item.id)}
                owner={
                  row.item.assignee
                    ? {
                        name: members.get(row.item.assignee.member_id) || '이름을 읽지 못함',
                        color: assigneeColor(row.item.assignee.member_id),
                      }
                    : null
                }
                today={today}
                selected={row.item.id === selectedId}
                onSelect={onSelect}
                onFold={onFold}
                onReveal={onReveal}
              />
            ))}
            <svg
              aria-hidden="true"
              className="pointer-events-none absolute text-text-muted"
              style={{ top: HEAD, left: lead }}
              width={axis.days * width}
              height={rows.length * ROW}
            >
              <defs>
                {[
                  [arrowId, 'currentColor'],
                  [`${arrowId}-hot`, CRITICAL],
                ].map(([id, fill]) => (
                  <marker
                    key={id}
                    id={id}
                    viewBox="0 0 10 10"
                    refX="9"
                    refY="5"
                    markerWidth="6"
                    markerHeight="6"
                    orient="auto"
                  >
                    <path d="M0,0 L10,5 L0,10 z" fill={fill} />
                  </marker>
                ))}
              </defs>
              {paths.map((path) => (
                <g key={path.key}>
                  <path
                    d={path.d}
                    fill="none"
                    stroke={path.hot ? CRITICAL : 'currentColor'}
                    strokeWidth={(path.hot ? 2.5 : 1.5) + Math.min(2, (path.many - 1) * 0.5)}
                    strokeDasharray={path.dash}
                    markerEnd={`url(#${path.hot ? `${arrowId}-hot` : arrowId})`}
                  />
                  {path.many > 1 ? (
                    <text
                      x={path.mid.x}
                      y={path.mid.y}
                      fontSize="11"
                      fill="currentColor"
                      dominantBaseline="middle"
                    >
                      {path.many}
                    </text>
                  ) : null}
                </g>
              ))}
            </svg>
            <div
              aria-hidden="true"
              className="pointer-events-none absolute bottom-0 bg-[color-mix(in_srgb,var(--color-brand-primary)_9%,transparent)]"
              style={{ left: lead + left(today), width, top: HEAD }}
            />
            <div
              aria-hidden="true"
              title="오늘"
              className="pointer-events-none absolute bottom-0 z-[5] w-0.5 bg-brand-primary"
              style={{ left: lead + left(today) + width / 2 - 1, top: HEAD }}
            />
          </div>
        </div>
      ) : (
        <p className="rounded-md border border-surface-border bg-surface-raised p-4 text-md text-text-subtle">
          {emptyText}
        </p>
      )}
      {rows.length && legend.length ? (
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-text-muted">
          <span>막대 색 — {lens}</span>
          {legend.map((entry) => (
            <span key={entry.key} className="inline-flex items-center gap-1">
              <span
                aria-hidden="true"
                className="inline-block size-2.5 rounded-sm"
                style={{ background: entry.color }}
              />
              {entry.label}
            </span>
          ))}
        </p>
      ) : null}
    </figure>
  );
}

/** 간트의 한 줄 — 왼쪽 칸(좌우로 밀어도 남음)과 날짜 축 위의 막대 */
function GanttLine({
  row,
  top,
  lead,
  width,
  left,
  color,
  hot,
  dim,
  edges,
  owner,
  today,
  selected,
  onSelect,
  onFold,
  onReveal,
}: {
  row: GanttRow;
  top: number;
  lead: number;
  width: number;
  left: (day: number) => number;
  color: string;
  hot: boolean;
  dim: boolean;
  edges: RowEdges | undefined;
  /** 담당 — 없으면 null */
  owner: { name: string; color: string } | null;
  /** 오늘(날짜 수) — 지연 구간을 오늘까지 늘린다 */
  today: number;
  selected: boolean;
  onSelect: (id: string) => void;
  onFold: (id: string) => void;
  onReveal: (row: string) => void;
}) {
  const reveal = edges ? edgeText(edges) : '';
  const late =
    row.span && !row.milestone && !row.group && !row.phaseHead ? lateDays(row.item, today) : 0;
  const label = rowLabel(row, owner ? owner.name : '', late);
  const done = row.item.status === '완료';
  // 접힌 묶음 안의 의존 — 왼쪽 칸에 둔다(막대 끝 뒤에 두면 오늘 둘레에 모인 선 · 막대와 겹친다)
  const inside = edges?.inside ? (
    <span
      title={`접힌 묶음 안 작업끼리 잇는 의존 ${edges.inside}`}
      className="shrink-0 text-sm font-normal whitespace-nowrap text-text-muted"
    >
      안쪽 의존 {edges.inside}
    </span>
  ) : null;
  const roomy = lead >= 320;
  const marks = (
    <>
      {reveal ? (
        <button
          type="button"
          data-design-id="PG-SCH-01:n-edge"
          aria-label={`${reveal} — 보이지 않는 작업 보기`}
          className="shrink-0 rounded-sm border border-surface-border px-1 text-sm font-normal text-text-link hover:bg-state-hover"
          onClick={() => onReveal(row.item.id)}
        >
          {reveal}
        </button>
      ) : null}
      {inside}
    </>
  );
  const bar = row.span ? (
    row.phaseHead || row.group ? (
      <span
        aria-hidden="true"
        className="absolute top-[8px] h-[var(--mlaa-size-timeline-summary)] rounded-sm"
        style={{
          left: left(row.span.start),
          width: (row.span.end - row.span.start + 1) * width,
          background: row.phaseHead ? phaseColor(row.phase) : 'var(--color-text-subtle)',
          boxShadow: hot ? `0 0 0 2px ${CRITICAL}` : undefined,
        }}
      />
    ) : row.milestone ? (
      <button
        type="button"
        tabIndex={-1}
        aria-label={label}
        title={label}
        className="absolute top-1 size-3.5 rotate-45 rounded-[3px]"
        style={{
          left: left(row.span.end) + width / 2 - 7,
          background: color,
          boxShadow: hot ? `0 0 0 3px ${CRITICAL}` : undefined,
        }}
        onClick={() => onSelect(row.item.id)}
      />
    ) : (
      <button
        type="button"
        tabIndex={-1}
        aria-label={label}
        title={label}
        data-design-id="PG-SCH-01:g-bar"
        data-bar={done ? 'done' : WAITING.has(row.item.status) ? 'wait' : undefined}
        className={cn(
          'absolute top-[2px] h-[var(--mlaa-size-timeline-bar)] overflow-hidden rounded-[3px] border-[1.5px]',
          !done && 'border-dashed',
        )}
        style={{
          left: left(row.span.start),
          width: Math.max(width, (row.span.end - row.span.start + 1) * width),
          borderColor: color,
          background: done ? color : `color-mix(in srgb, ${color} 22%, transparent)`,
          boxShadow: hot
            ? `0 0 0 3px ${CRITICAL}`
            : row.item.overdue
              ? '0 0 0 2px var(--color-tone-danger-fg)'
              : undefined,
        }}
        onClick={() => onSelect(row.item.id)}
      />
    )
  ) : row.phaseHead ? null : (
    <span
      className="sticky inline-block text-sm leading-[22px] text-text-subtle"
      style={{ left: lead + 8 }}
    >
      날짜 없음{edges?.undated ? ` · 의존 ${edges.undated}` : ''}
    </span>
  );
  const progress =
    row.span && row.progress && !row.milestone && !row.group && !row.phaseHead ? (
      <span
        aria-hidden="true"
        data-progress=""
        className="pointer-events-none absolute top-[2px] h-[var(--mlaa-size-timeline-bar)] rounded-[3px]"
        style={{
          left: left(row.progress.start),
          width: (row.progress.end - row.progress.start + 1) * width,
          background: color,
        }}
      />
    ) : null;
  const check =
    done && row.span && !row.group && !row.phaseHead ? (
      // 끝남 — 막대 안 가운데(마일스톤은 마름모 뒤)
      <span
        aria-hidden="true"
        className={cn(
          'pointer-events-none absolute top-0 text-center text-md leading-[22px] font-bold',
          row.milestone ? 'text-tone-success-fg' : 'text-surface-bg',
        )}
        style={
          row.milestone
            ? { left: left(row.span.end) + width / 2 + 10 }
            : {
                left: left(row.span.start),
                width: Math.max(width, (row.span.end - row.span.start + 1) * width),
              }
        }
      >
        ✓
      </span>
    ) : null;
  // 지연 — 계획 끝 다음 날부터 오늘까지 빗금 · 빨간 테두리, 그 뒤에 「지연 n일」
  const overrun =
    late && row.span ? (
      <>
        <span
          aria-hidden="true"
          data-late={late}
          className="pointer-events-none absolute top-[2px] h-[var(--mlaa-size-timeline-bar)] rounded-r-[3px] border-[1.5px] border-l-0 border-tone-danger-fg"
          style={{
            left: left(row.span.end + 1),
            width: late * width,
            backgroundImage:
              'repeating-linear-gradient(135deg, var(--color-tone-danger-fg) 0 2px, transparent 2px 6px)',
          }}
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-0 text-sm leading-[22px] font-bold whitespace-nowrap text-tone-danger-fg"
          style={{ left: left(row.span.end + 1) + late * width + 6 }}
        >
          지연 {late}일
        </span>
      </>
    ) : null;
  return (
    <div
      className={cn(
        'absolute left-0 flex w-full border-b border-surface-border',
        (row.group || row.phaseHead) && 'bg-surface-sunken',
        dim && 'opacity-40',
      )}
      style={{ top, height: ROW }}
    >
      {row.phaseHead ? (
        <div
          data-design-id="PG-SCH-01:cut"
          style={{ width: lead, borderLeftColor: phaseColor(row.phaseHead.phase) }}
          className="sticky left-0 z-10 flex shrink-0 items-center gap-1 border-r border-l-4 border-surface-border bg-surface-sunken px-2 text-md font-bold text-text-strong"
        >
          <button
            type="button"
            aria-expanded={!row.phaseHead.folded}
            disabled={row.phaseHead.count === 0}
            aria-label={`단계 ${row.phaseHead.label} — 작업 ${row.phaseHead.count ? `${row.phaseHead.count}건 가운데 끝남 ${row.phaseHead.done}건` : '0건'} ${row.phaseHead.folded ? '펼치기' : '접기'}`}
            className="min-w-0 flex-1 truncate rounded-sm px-1 text-left hover:bg-state-hover disabled:hover:bg-transparent"
            onClick={() => onFold(row.item.id)}
          >
            <span aria-hidden="true" className="inline-flex items-center gap-1.5">
              <span className="w-2.5 text-text-muted">
                {row.phaseHead.count === 0 ? '·' : row.phaseHead.folded ? '▸' : '▾'}
              </span>
              <span className="min-w-4 font-mono text-text-muted">
                {PHASES.indexOf(row.phaseHead.phase as (typeof PHASES)[number]) + 1 || '–'}
              </span>
              <span
                title={row.phaseHead.label}
                className="inline-flex h-3.5 items-center rounded-[4px] px-1 text-sm leading-none font-bold"
                style={{
                  background: phaseColor(row.phaseHead.phase),
                  color: 'var(--mlaa-color-phase-on)',
                }}
              >
                {row.phaseHead.label.slice(0, 1)}
              </span>
              <span className="truncate">{row.phaseHead.label}</span>
              <span className="font-mono font-normal text-text-muted">
                {row.phaseHead.count ? `${row.phaseHead.done}/${row.phaseHead.count}` : '없음'}
              </span>
            </span>
          </button>
          {marks}
        </div>
      ) : (
        <div
          style={{ width: lead, borderLeftColor: phaseColor(row.phase) }}
          className={cn(
            'sticky left-0 z-10 flex shrink-0 items-center gap-1 border-r border-surface-border px-2 text-md',
            row.phase && 'border-l-4',
            row.group ? 'bg-surface-sunken font-semibold' : 'bg-surface-raised',
            selected && 'bg-state-selected',
          )}
        >
          <span aria-hidden="true" className="shrink-0" style={{ width: row.depth * 12 }} />
          {row.group ? (
            <button
              type="button"
              aria-expanded={!row.folded}
              aria-label={`${row.item.wbs_no ?? ''} ${row.item.title ?? ''} 묶음 ${row.folded ? '펼치기' : '접기'}`}
              className="shrink-0 rounded-sm px-1 hover:bg-state-hover"
              onClick={() => onFold(row.item.id)}
            >
              <span aria-hidden="true">{row.folded ? '▸' : '▾'}</span>
            </button>
          ) : null}
          <button
            type="button"
            aria-label={label}
            aria-pressed={selected}
            className="min-w-0 flex-1 truncate text-left hover:underline"
            onClick={() => onSelect(row.item.id)}
          >
            <span className="mr-1 inline-block min-w-10 font-mono font-semibold text-text-strong">
              {row.item.wbs_no}
            </span>
            {row.item.title}
            {row.group ? (
              <span className="font-normal text-text-muted">
                {' '}
                · {row.item.children_done ?? 0}/
                {(row.item.children_done ?? 0) + (row.item.children_left ?? 0)}
              </span>
            ) : null}
          </button>
          {marks}
          {roomy ? (
            <span className="hidden shrink-0 tablet:inline-flex">
              <StatusBadge tone={statusTone(row.item.status)}>{row.item.status}</StatusBadge>
            </span>
          ) : null}
          {row.group ? null : owner ? (
            <span
              data-design-id="PG-SCH-01:g-row"
              title={owner.name}
              aria-hidden="true"
              className="inline-flex size-4 shrink-0 items-center justify-center rounded-full text-sm leading-none font-bold text-surface-bg"
              style={{ background: owner.color }}
            >
              {owner.name.slice(0, 1)}
            </span>
          ) : (
            <span
              aria-hidden="true"
              className="shrink-0 text-sm font-normal whitespace-nowrap text-text-subtle"
            >
              담당 없음
            </span>
          )}
        </div>
      )}
      <div className="relative shrink-0 grow">
        {bar}
        {progress}
        {overrun}
        {check}
      </div>
    </div>
  );
}
