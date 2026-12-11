import { useId, useRef, useState } from 'react';

import { formatDay } from '../../../shared/lib/when';
import { cn } from '../../../shared/lib/cn';
import { Button } from '../../../shared/ui/base/button';
import { StatusBadge, type StatusTone } from '../../../shared/ui/base/status-badge';
import { valuesOf } from '../../foundation/records';
import {
  axisMonths,
  dayParts,
  ganttAxis,
  lineKind,
  type DependencyLine,
  type GanttRow,
} from '../model/diagram';
import { dayIso, statusTone } from '../model/work';

const ROW = 32;
const HEAD = 48;
const WIDTHS = [6, 10, 16, 24, 36] as const;

/** 막대 색 — 상태 표지와 같은 톤 */
const TONE_COLOR: Record<StatusTone, string> = {
  neutral: 'var(--color-tone-neutral-fg)',
  info: 'var(--color-tone-info-fg)',
  progress: 'var(--color-tone-progress-fg)',
  success: 'var(--color-tone-success-fg)',
  warning: 'var(--color-tone-warning-fg)',
  danger: 'var(--color-tone-danger-fg)',
};

/** 단계 색 — 머리줄의 띠와 작업 줄 왼쪽 끝의 가는 띠 */
const PHASE_COLOR: Record<string, string> = {
  '기획·요구': 'var(--color-tone-info-fg)',
  설계: 'var(--color-tone-progress-fg)',
  개발: 'var(--color-tone-success-fg)',
  시험: 'var(--color-tone-warning-fg)',
  '배포·운영': 'var(--color-brand-primary)',
  관리: 'var(--color-tone-neutral-fg)',
};
const phaseColor = (phase: string | undefined) =>
  (phase && PHASE_COLOR[phase]) || 'var(--color-surface-border-strong)';
/** 선의 모양 — 의존 종류마다 다르다(색만으로 가르지 않는다) */
const LINE_DASH: Record<string, string | undefined> = {
  '실행 선행': undefined,
  '산출물 의존': '6 3',
  '검증 의존': '1.5 3',
};
const CRITICAL = 'var(--color-tone-danger-fg)';

const day = (value: unknown) => formatDay(dayIso(value)) || '미정';

/** 줄의 읽어 주는 이름 — 번호 · 이름 · 기간 · 상태 */
function rowLabel(row: GanttRow): string {
  const values = valuesOf(row.item);
  const actual =
    (row.item.actual_start ? ` · 실제 시작 ${formatDay(row.item.actual_start)}` : '') +
    (row.item.actual_end ? ` · 실제 끝 ${formatDay(row.item.actual_end)}` : '');
  return `${row.item.wbs_no ?? ''} ${row.item.title ?? ''} · 시작 예정 ${day(values['wbs.start_plan'])} · 마감 ${day(values['wbs.due'])}${actual} · ${row.item.status}`;
}

/**
 * 간트(읽기) — 왼쪽은 작업(묶음 머리 · 작업 줄), 오른쪽은 날짜 축의 막대.
 * 연한 막대는 계획, 진한 막대는 실제(착수한 날 ~ 오늘 또는 끝난 날). 고치는 곳은 작업 상세다.
 */
export function WorkGantt({
  rows,
  lines,
  critical,
  members,
  mineId,
  selectedId,
  onSelect,
  onFold,
  today,
  emptyText,
}: {
  rows: readonly GanttRow[];
  lines: readonly DependencyLine[];
  /** 임계 경로에 든 작업 — 켰을 때만(끄면 없음) */
  critical?: ReadonlySet<string>;
  members: ReadonlyMap<string, string>;
  /** 내 담당을 도드라지게 — 내 구성원 ID(끄면 없음) */
  mineId?: string;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onFold: (id: string) => void;
  today: number;
  /** 그릴 작업이 없을 때의 글 */
  emptyText: string;
}) {
  const [step, setStep] = useState(2);
  const width = WIDTHS[step];
  const scroll = useRef<HTMLDivElement>(null);
  const arrowId = `gantt-arrow-${useId().replace(/:/g, '')}`;
  const axis = ganttAxis(rows, today);
  const months = axisMonths(axis.from, axis.days);
  const index = new Map(rows.map((row, at) => [row.item.id, at]));
  const left = (dayNo: number) => (dayNo - axis.from) * width;
  const dim = (row: GanttRow) => !!mineId && row.item.assignee?.member_id !== mineId;

  const paths = lines.flatMap((line) => {
    const from = rows[index.get(line.from) ?? -1];
    const to = rows[index.get(line.to) ?? -1];
    if (!from?.span || !to?.span) return [];
    const x1 = left(from.span.end + 1);
    const y1 = (index.get(line.from) as number) * ROW + ROW / 2;
    const x2 = left(to.span.start);
    const y2 = (index.get(line.to) as number) * ROW + ROW / 2;
    return [
      {
        key: `${line.from}>${line.to}`,
        d: `M${x1} ${y1}h5V${y2}H${Math.max(x2, x1 + 9)}`,
        dash: LINE_DASH[lineKind(line)],
        hot: !!critical?.has(line.from) && !!critical.has(line.to),
      },
    ];
  });

  return (
    <figure data-design-id="PG-SCH-01:d-gantt" className="m-0 flex min-w-0 flex-col gap-2">
      <figcaption className="sr-only">
        간트 — 작업 {rows.length}줄. 같은 내용은 보기 「표」에서 표로 읽습니다
      </figcaption>
      <div className="flex flex-wrap items-center gap-2" role="toolbar" aria-label="간트 보기 크기">
        <Button
          data-design-id="PG-SCH-01:b-zout"
          disabled={step === 0}
          onClick={() => setStep((before) => Math.max(0, before - 1))}
        >
          축소
        </Button>
        <Button
          data-design-id="PG-SCH-01:b-zin"
          disabled={step === WIDTHS.length - 1}
          onClick={() => setStep((before) => Math.min(WIDTHS.length - 1, before + 1))}
        >
          확대
        </Button>
        <Button
          data-design-id="PG-SCH-01:b-today"
          onClick={() => {
            if (scroll.current) scroll.current.scrollLeft = Math.max(0, left(today) - 160);
          }}
        >
          오늘로
        </Button>
        <details data-design-id="PG-SCH-01:key" className="text-md text-text-muted">
          <summary className="cursor-pointer text-text-link">범례</summary>
          <p className="mt-1">
            연한 막대는 계획(시작 예정 ~ 마감), 진한 막대는 실제 — 착수한 날부터 오늘까지, 끝났으면
            끝난 날까지입니다. 진한 막대가 연한 막대 밖으로 나가면 계획보다 일찍 시작했거나 늦게
            끝난 것입니다. 막대 색은 상태, 붉은 테두리는 마감 지남, 마름모는 마일스톤, 가는 막대는
            묶음(하위 작업의 기간), 세로 선은 오늘, 화살표는 앞 작업 → 뒤 작업입니다. 화살표의
            실선은 실행 선행, 긴 점선은 산출물 의존, 짧은 점선은 검증 의존입니다. 단계 머리줄과 줄
            왼쪽 끝의 띠 색은 단계이고, 임계 경로를 켜면 끝 날짜를 정하는 가장 긴 줄기의 막대와
            화살표가 붉고 굵게 보입니다. 날짜는 줄을 고른 뒤 옆 상자에서 고칩니다.
          </p>
        </details>
      </div>
      {rows.length ? (
        <div className="grid grid-cols-[minmax(9rem,42%)_minmax(0,1fr)] overflow-hidden rounded-md border border-surface-border bg-surface-raised">
          <div className="min-w-0 border-r border-surface-border">
            <div
              style={{ height: HEAD }}
              className="flex items-end border-b border-surface-border px-2 pb-1 text-sm font-semibold text-text-muted"
            >
              작업 · 상태 · 담당
            </div>
            {rows.map((row) =>
              row.phaseHead ? (
                <div
                  key={row.item.id}
                  data-design-id="PG-SCH-01:cut"
                  style={{ height: ROW, borderLeftColor: phaseColor(row.phaseHead.phase) }}
                  className="flex items-center gap-1 border-b border-l-4 border-surface-border bg-surface-sunken px-2 text-md font-bold text-text-strong"
                >
                  <button
                    type="button"
                    aria-expanded={!row.phaseHead.folded}
                    disabled={row.phaseHead.count === 0}
                    aria-label={`단계 ${row.phaseHead.label} — 작업 ${row.phaseHead.count}건 ${row.phaseHead.folded ? '펼치기' : '접기'}`}
                    className="min-w-0 flex-1 truncate rounded-sm px-1 text-left hover:bg-state-hover disabled:hover:bg-transparent"
                    onClick={() => onFold(row.item.id)}
                  >
                    <span aria-hidden="true">
                      {row.phaseHead.count === 0 ? '·' : row.phaseHead.folded ? '▸' : '▾'}
                    </span>{' '}
                    {row.phaseHead.label}
                    <span className="font-normal text-text-muted">
                      {' '}
                      · {row.phaseHead.count ? `${row.phaseHead.count}건` : '없음'}
                    </span>
                  </button>
                </div>
              ) : (
                <div
                  key={row.item.id}
                  style={{ height: ROW, borderLeftColor: phaseColor(row.phase) }}
                  className={cn(
                    'flex items-center gap-1 border-b border-surface-border px-2 text-md',
                    row.phase && 'border-l-4',
                    row.group && 'bg-surface-sunken font-semibold',
                    row.item.id === selectedId && 'bg-state-selected',
                    dim(row) && 'opacity-40',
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
                    aria-label={rowLabel(row)}
                    aria-pressed={row.item.id === selectedId}
                    className="min-w-0 flex-1 truncate text-left hover:underline"
                    onClick={() => onSelect(row.item.id)}
                  >
                    <span className="font-mono text-text-muted">{row.item.wbs_no}</span>{' '}
                    {row.item.title}
                    {row.group ? (
                      <span className="font-normal text-text-muted">
                        {' '}
                        · {row.item.children_done ?? 0}/
                        {(row.item.children_done ?? 0) + (row.item.children_left ?? 0)}
                      </span>
                    ) : null}
                  </button>
                  <span className="hidden shrink-0 tablet:inline-flex">
                    <StatusBadge tone={statusTone(row.item.status)}>{row.item.status}</StatusBadge>
                  </span>
                  <span className="hidden max-w-24 shrink-0 truncate text-sm font-normal text-text-muted desktop:inline">
                    {row.item.assignee
                      ? members.get(row.item.assignee.member_id) || '이름을 읽지 못함'
                      : '담당 없음'}
                  </span>
                </div>
              ),
            )}
          </div>
          <div
            ref={scroll}
            role="group"
            aria-label="간트의 날짜 축 — 좌우로 밀어 봅니다"
            tabIndex={0}
            className="overflow-x-auto"
          >
            <div className="relative min-w-full" style={{ width: axis.days * width }}>
              <div
                aria-hidden="true"
                style={{ height: HEAD }}
                className="border-b border-surface-border text-sm text-text-muted"
              >
                <div className="flex h-1/2">
                  {months.map((month) => (
                    <span
                      key={month.label}
                      style={{ width: month.days * width }}
                      className="shrink-0 truncate border-r border-surface-border px-1 font-semibold"
                    >
                      {month.days * width >= 56 ? month.label : ''}
                    </span>
                  ))}
                </div>
                <div className="flex h-1/2">
                  {Array.from({ length: axis.days }, (_, at) => {
                    const parts = dayParts(axis.from + at);
                    const weekend = parts.week === 0 || parts.week === 6;
                    return (
                      <span
                        key={at}
                        style={{ width }}
                        className={cn('shrink-0 text-center', weekend && 'bg-surface-sunken')}
                      >
                        {width >= 16 || parts.week === 1 ? parts.date : ''}
                      </span>
                    );
                  })}
                </div>
              </div>
              {rows.map((row) => {
                if (row.phaseHead)
                  return (
                    <div
                      key={row.item.id}
                      aria-hidden="true"
                      style={{ height: ROW }}
                      className="border-b border-surface-border bg-surface-sunken"
                    />
                  );
                const color = TONE_COLOR[statusTone(row.item.status)];
                const hot = !!critical?.has(row.item.id);
                return (
                  <div
                    key={row.item.id}
                    style={{ height: ROW }}
                    className={cn(
                      'relative border-b border-surface-border',
                      row.group && 'bg-surface-sunken',
                      dim(row) && 'opacity-40',
                    )}
                  >
                    {!row.span ? (
                      <span className="sticky left-2 inline-block text-sm leading-8 text-text-subtle">
                        날짜 없음
                      </span>
                    ) : row.group ? (
                      <span
                        aria-hidden="true"
                        className="absolute top-3 h-2 rounded-sm bg-text-subtle"
                        style={{
                          left: left(row.span.start),
                          width: (row.span.end - row.span.start + 1) * width,
                        }}
                      />
                    ) : row.milestone ? (
                      <button
                        type="button"
                        tabIndex={-1}
                        aria-label={rowLabel(row)}
                        title={rowLabel(row)}
                        className="absolute top-2 size-4 rotate-45 rounded-sm"
                        style={{ left: left(row.span.end) + width / 2 - 8, background: color }}
                        onClick={() => onSelect(row.item.id)}
                      />
                    ) : (
                      <button
                        type="button"
                        tabIndex={-1}
                        aria-label={rowLabel(row)}
                        title={rowLabel(row)}
                        className="absolute top-2 h-4 overflow-hidden rounded-sm border"
                        style={{
                          left: left(row.span.start),
                          width: Math.max(width, (row.span.end - row.span.start + 1) * width),
                          borderColor: color,
                          background: `color-mix(in srgb, ${color} 22%, transparent)`,
                          boxShadow: hot
                            ? `0 0 0 3px ${CRITICAL}`
                            : row.item.overdue
                              ? '0 0 0 2px var(--color-tone-danger-fg)'
                              : undefined,
                        }}
                        onClick={() => onSelect(row.item.id)}
                      ></button>
                    )}
                    {row.span && row.progress && !row.milestone ? (
                      <span
                        aria-hidden="true"
                        data-progress=""
                        className="pointer-events-none absolute top-2 h-4 rounded-sm"
                        style={{
                          left: left(row.progress.start),
                          width: (row.progress.end - row.progress.start + 1) * width,
                          background: color,
                        }}
                      />
                    ) : null}
                  </div>
                );
              })}
              <svg
                aria-hidden="true"
                className="pointer-events-none absolute left-0 text-text-subtle"
                style={{ top: HEAD }}
                width={axis.days * width}
                height={rows.length * ROW}
              >
                <defs>
                  <marker
                    id={arrowId}
                    viewBox="0 0 10 10"
                    refX="9"
                    refY="5"
                    markerWidth="6"
                    markerHeight="6"
                    orient="auto"
                  >
                    <path d="M0,0 L10,5 L0,10 z" fill="currentColor" />
                  </marker>
                </defs>
                {paths.map((path) => (
                  <path
                    key={path.key}
                    d={path.d}
                    fill="none"
                    stroke={path.hot ? CRITICAL : 'currentColor'}
                    strokeWidth={path.hot ? 2.4 : 1.2}
                    strokeDasharray={path.dash}
                    markerEnd={`url(#${arrowId})`}
                  />
                ))}
              </svg>
              <div
                aria-hidden="true"
                title="오늘"
                className="pointer-events-none absolute inset-y-0 w-0.5 bg-brand-primary"
                style={{ left: left(today) + width / 2 }}
              />
            </div>
          </div>
        </div>
      ) : (
        <p className="rounded-md border border-surface-border bg-surface-raised p-4 text-md text-text-subtle">
          {emptyText}
        </p>
      )}
    </figure>
  );
}
