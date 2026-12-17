import { useMemo, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

import { Button } from '../../../shared/ui/base/button';
import { RelationGraph } from '../../../shared/ui/relation-graph';
import { ErrorState } from '../../../shared/ui/state/state-panel';
import { useAllWork, type WorkListQuery } from '../api/work';
import {
  criticalPath,
  dependencyLines,
  firstOutline,
  ganttView,
  networkGraph,
  outlineFolds,
  phaseCounts,
  todayNumber,
  undatedNearPath,
  windowRange,
  type DateWindow,
  type OutlineLevel,
} from '../model/diagram';
import { PHASES, phaseLabel } from '../model/work';
import { ToggleButton } from './diagram-options';
import { edgeText, WorkGantt, type Lens, type Scale } from './work-gantt';

/** 그림 부품이 처음 열 때 고르는 가장 작은 배율과, 그 대신 여는 읽히는 배율 */
const OPEN_FLOOR = 0.6;
const READABLE = 0.8;

type Condition = Omit<WorkListQuery, 'page' | 'size' | 'sort' | 'parent' | 'assigneeId'>;

const filtered = (query: Condition) =>
  !!query.keyword || !!query.status || !!query.level || !!query.phase || !!query.overdue;

/**
 * 그림 보기(간트 · 네트워크) — 프로젝트의 작업을 모두 읽어 그린다. 보이는 범위는 개요 수준 · 거르기 · 기간 창으로 정하고,
 * 줄 · 상자를 고르면 옆 상자에서 기간과 선행을 고친다. 임계 경로는 거르기 · 접기와 상관없이 모든 작업으로 셈한다
 */
export function WorkDiagram({
  projectId,
  view,
  query,
  outline: picked,
  dateWindow,
  lens,
  scale,
  members,
  mineId,
  selectedId,
  onSelect,
  onTable,
  onPhase,
  emptyText,
  toolSlot,
  lensPicker,
  scalePicker,
}: {
  projectId: string;
  view: 'gantt' | 'net';
  query: Condition;
  /** 고른 개요 수준 — 바뀌면 사람이 따로 접고 편 것을 버리고 그 깊이로 다시 접는다. 없으면 읽은 작업 수로 정한다 */
  outline?: OutlineLevel;
  /** 기간 창(간트만) */
  dateWindow: DateWindow;
  /** 막대 색(간트만) */
  lens: Lens;
  /** 눈금(간트만) */
  scale: Scale;
  members: ReadonlyMap<string, string>;
  /** 「내 담당」을 켰을 때의 내 구성원 ID — 거르지 않고 도드라지게만 한다 */
  mineId?: string;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  /** 보기 「표」로 */
  onTable: () => void;
  /** 단계 하나로 좁히기 — 네트워크가 커서 읽기 어려울 때 */
  onPhase: (phase: string) => void;
  /** 그릴 작업이 없을 때의 글 — 조건을 걸었는지, 작업을 더할 수 있는지에 따라 다르다 */
  emptyText: string;
  /** 화면 도구줄의 자리 — 있으면 임계 경로 · 크기 · 범례를 그 한 줄에 놓는다 */
  toolSlot?: HTMLElement | null;
  /** 범례를 펼친 곳에 놓을 막대 색 고르기 */
  lensPicker?: ReactNode;
  /** 간트 확대 묶음 끝에 놓을 눈금 고르기 */
  scalePicker?: ReactNode;
}) {
  const [folds, setFolds] = useState<{ outline: OutlineLevel; set: ReadonlySet<string> } | null>(
    null,
  );
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const [revealed, setRevealed] = useState<string | null>(null);
  const [crit, setCrit] = useState(false);
  const [zoom, setZoom] = useState<number | undefined>(undefined);
  const narrow = filtered(query);
  const read = useAllWork(projectId, {});
  const match = useAllWork(projectId, query, narrow);
  const all = read.items;
  const outline = picked ?? firstOutline(all?.length ?? 0);
  const today = todayNumber();

  const shown = useMemo(
    () => (narrow ? (match.items ? new Set(match.items.map((item) => item.id)) : null) : null),
    [narrow, match.items],
  );
  // 사람이 접거나 펴기 전에는 개요 수준대로 접는다
  const closed = useMemo(
    () => (folds && folds.outline === outline ? folds.set : outlineFolds(all ?? [], outline)),
    [folds, outline, all],
  );
  const range = useMemo(
    () => (view === 'gantt' && all ? windowRange(all, dateWindow, today) : null),
    [view, all, dateWindow, today],
  );
  const drawn = useMemo(
    () => (all ? ganttView({ all, shown, folded: closed, window: range, today }) : null),
    [all, shown, closed, range, today],
  );
  const critical = useMemo(
    () => (crit && all ? criticalPath(all, dependencyLines(all).lines) : new Set<string>()),
    [crit, all],
  );
  const hotRows = useMemo(
    () => new Set(drawn ? [...critical].flatMap((id) => drawn.anchor(id) ?? []) : ([] as string[])),
    [critical, drawn],
  );
  const gaps = useMemo(
    () => (crit && all ? undatedNearPath(all, critical) : 0),
    [crit, all, critical],
  );
  const graph = useMemo(
    () => (drawn && view === 'net' ? networkGraph(drawn.rows, drawn.lines, members, opened) : null),
    [drawn, view, members, opened],
  );
  const names = useMemo(
    () => new Map((all ?? []).map((item) => [item.id, `${item.wbs_no ?? ''} ${item.title ?? ''}`])),
    [all],
  );
  const mine = useMemo(
    () =>
      new Set(
        mineId
          ? (all ?? []).filter((item) => item.assignee?.member_id === mineId).map((i) => i.id)
          : [],
      ),
    [all, mineId],
  );

  const failed = read.isError ? read : narrow && match.isError ? match : null;
  if (failed)
    return (
      <ErrorState
        error={failed.error}
        title="일정을 불러오지 못했습니다"
        onRetry={() => void failed.refetch()}
      />
    );
  if (!all || !drawn || (narrow && !shown))
    return <p className="text-md text-text-subtle">읽는 중입니다</p>;

  const fold = (id: string) => {
    const next = new Set(closed);
    if (!next.delete(id)) next.add(id);
    setFolds({ outline, set: next });
  };
  const hiddenBoxes = graph
    ? [...graph.folded.values()].reduce((sum, ids) => sum + ids.length, 0)
    : 0;
  const workRows = drawn.rows.filter((row) => !row.phaseHead).length;
  const { tally } = drawn;
  const counts = phaseCounts(all);
  const reveal = revealed ? drawn.edges.get(revealed) : undefined;
  const revealRow = revealed ? drawn.rows.find((row) => row.item.id === revealed) : undefined;
  const placed = [
    tally.drawn + tally.grouped ? `선 ${tally.drawn + tally.grouped}` : '',
    tally.grouped ? `그 가운데 접힌 묶음으로 ${tally.grouped}` : '',
    tally.inside ? `접힌 묶음 안 ${tally.inside}` : '',
    tally.edge ? `줄 끝 표지 ${tally.edge}` : '',
    tally.undated ? `날짜 없음 표지 ${tally.undated}` : '',
    tally.unseen ? `두 작업 모두 지금 줄에 없음 ${tally.unseen}` : '',
  ].filter(Boolean);

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <p className="text-md text-text-muted">
        작업 {all.length}건 가운데 {workRows}줄
        {tally.total ? ` · 의존 ${tally.total} — ${placed.join(' · ')}` : ''}
        {mineId ? ` · 내 담당 ${mine.size}건을 도드라지게` : ''}. 줄이나 상자를 고르면 옆 상자에서
        기간과 선행을 고칩니다. 같은 내용을 표로 읽으려면{' '}
        <button type="button" className="text-text-link underline" onClick={onTable}>
          보기 「표」
        </button>
        로 갑니다.
      </p>
      <p className="sr-only" role="status">
        {workRows}줄 보임
      </p>
      <div className="flex flex-wrap items-center gap-3 text-md">
        {(() => {
          const box = (
            <ToggleButton designId="PG-SCH-01:crit" pressed={crit} onChange={setCrit}>
              임계 경로
            </ToggleButton>
          );
          return toolSlot ? createPortal(box, toolSlot) : box;
        })()}
        {crit ? (
          <span className="text-text-muted" role="status">
            {critical.size
              ? `끝 날짜를 정하는 가장 긴 줄기 — 작업 ${critical.size}건`
              : '날짜가 있는 작업을 잇는 의존이 없어 셈할 줄기가 없습니다'}
            {gaps ? ` · 날짜 없는 작업 ${gaps} — 셈이 덜 됨` : ''}
          </span>
        ) : null}
      </div>
      {reveal && revealRow ? (
        <section
          aria-label="지금 줄에 없는 앞 · 뒤 작업"
          className="flex flex-col gap-2 rounded-md border border-surface-border bg-surface-raised p-3 text-md"
        >
          <p className="flex flex-wrap items-center gap-2">
            <span className="font-semibold">
              {revealRow.phaseHead
                ? `단계 ${revealRow.phaseHead.label}`
                : `${revealRow.item.wbs_no ?? ''} ${revealRow.item.title ?? ''}`}
            </span>
            <span className="text-text-muted">
              {edgeText(reveal)} — 거르기 · 기간 창으로 지금 줄에 없습니다. 고르면 옆 상자에서
              봅니다.
            </span>
            <Button onClick={() => setRevealed(null)}>닫기</Button>
          </p>
          {(
            [
              ['앞 작업', reveal.before],
              ['뒤 작업', reveal.after],
            ] as const
          ).map(([label, ids]) =>
            ids.length ? (
              <div key={label} className="flex flex-wrap items-center gap-2">
                <span className="text-text-muted">{label}</span>
                {ids.map((id) => (
                  <Button key={id} onClick={() => onSelect(id)}>
                    {names.get(id)?.trim() || '읽지 못한 작업'}
                  </Button>
                ))}
              </div>
            ) : null,
          )}
        </section>
      ) : null}
      {view === 'gantt' ? (
        <WorkGantt
          rows={drawn.rows}
          lines={drawn.lines}
          edges={drawn.edges}
          {...(crit ? { critical, hotRows } : {})}
          window={range}
          scale={scale}
          lens={lens}
          members={members}
          mineId={mineId}
          selectedId={selectedId}
          onSelect={(id) => onSelect(selectedId === id ? null : id)}
          onFold={fold}
          onReveal={(row) => setRevealed((before) => (before === row ? null : row))}
          today={today}
          emptyText={emptyText}
          toolSlot={toolSlot}
          lensPicker={lensPicker}
          scalePicker={scalePicker}
        />
      ) : graph ? (
        <>
          {hiddenBoxes ? (
            <p className="text-md text-text-muted">
              선이 없는 작업 {hiddenBoxes}건은 상자 하나로 접었습니다 — 그 상자를 누르면 펼칩니다.
              {opened.size ? (
                <>
                  {' '}
                  <button
                    type="button"
                    className="text-text-link underline"
                    onClick={() => setOpened(new Set())}
                  >
                    다시 접기
                  </button>
                </>
              ) : null}
            </p>
          ) : opened.size ? (
            <p className="text-md text-text-muted">
              선이 없는 작업도 모두 펼쳤습니다.{' '}
              <button
                type="button"
                className="text-text-link underline"
                onClick={() => setOpened(new Set())}
              >
                다시 접기
              </button>
            </p>
          ) : null}
          {!query.phase && all.length > 40 && counts.size > 1 ? (
            <p className="flex flex-wrap items-center gap-2 text-md text-text-muted">
              상자가 많아 글자가 작으면 단계 하나만 봅니다:
              {PHASES.filter((phase) => counts.has(phase)).map((phase) => (
                <Button key={phase} onClick={() => onPhase(phase)}>
                  {phaseLabel(phase)} {counts.get(phase)}
                </Button>
              ))}
            </p>
          ) : null}
          {graph.nodes.length ? (
            <RelationGraph
              designId="PG-SCH-01:d-net"
              title="작업 네트워크"
              nodes={graph.nodes}
              edges={graph.edges}
              layout={graph.layout}
              selected={
                selectedId && graph.nodes.some((n) => n.id === selectedId) ? selectedId : null
              }
              onSelect={(id) => {
                if (id && graph.folded.has(id)) setOpened(new Set([...opened, id]));
                else if (id && id.startsWith('phase:')) fold(id);
                else onSelect(id);
              }}
              {...(crit && hotRows.size
                ? { highlight: hotRows }
                : mine.size
                  ? { highlight: mine }
                  : {})}
              {...(zoom === undefined ? {} : { zoom })}
              onZoom={(value) =>
                setZoom((before) =>
                  // 처음 열 때 · 칸 크기가 바뀔 때 부품이 고르는 가장 작은 배율은 글자가 작다 — 읽히는 배율로 올려 연다.
                  // 사람이 한 칸씩 줄여 내려온 값(바로 앞이 읽히는 배율보다 작음)은 그대로 둔다
                  value === OPEN_FLOOR && (before === undefined || before >= READABLE)
                    ? READABLE
                    : value,
                )
              }
            />
          ) : (
            <p className="rounded-md border border-surface-border bg-surface-raised p-4 text-md text-text-subtle">
              {emptyText}
            </p>
          )}
          <p className="text-md text-text-muted">
            상자는 작업(번호 · 이름 · 상태 · 담당), 화살표는 앞 작업 → 뒤 작업입니다. 왼쪽 줄일수록
            먼저 시작합니다. 실선은 실행 선행, 점선은 산출물 의존 · 검증 의존입니다(아래 표의 선
            이름에 종류가 적혀 있습니다). 접힌 묶음 · 단계는 상자 하나로 보이고, 그 안의 작업으로
            가는 화살표는 그 상자에 닿습니다. 선행은 상자를 고른 뒤 옆 상자에서 잇고, 끊기는 작업
            상세의 선후 작업 탭에서 합니다.
          </p>
        </>
      ) : null}
    </div>
  );
}
