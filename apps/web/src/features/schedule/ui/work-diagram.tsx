import { useMemo, useState } from 'react';

import { Button } from '../../../shared/ui/base/button';
import { Checkbox } from '../../../shared/ui/base/field';
import { RelationGraph } from '../../../shared/ui/relation-graph';
import { ErrorState } from '../../../shared/ui/state/state-panel';
import { useWorkChunk, type WorkListQuery } from '../api/work';
import {
  CHUNK,
  criticalPath,
  dependencyLines,
  ganttRows,
  networkGraph,
  phaseCounts,
  todayNumber,
  topGroups,
  withPhaseHeads,
} from '../model/diagram';
import { PHASES, phaseLabel } from '../model/work';
import { WorkGantt } from './work-gantt';

/** 그림 부품이 처음 열 때 고르는 가장 작은 배율과, 그 대신 여는 읽히는 배율 */
const OPEN_FLOOR = 0.6;
const READABLE = 0.8;

/**
 * 그림 보기(간트 · 네트워크) — 같은 작업을 그림으로 읽는다. 줄 · 상자를 고르면 옆 상자에서 기간과 선행을 고친다.
 * 한 장에 200건까지만 읽어 그리고, 넘으면 장을 넘긴다(그때 간트의 맨 위 묶음은 접힌 채 연다).
 */
export function WorkDiagram({
  projectId,
  view,
  query,
  members,
  mineId,
  selectedId,
  onSelect,
  onTable,
  onPhase,
  emptyText,
}: {
  projectId: string;
  view: 'gantt' | 'net';
  query: Omit<WorkListQuery, 'page' | 'size' | 'sort' | 'parent'>;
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
}) {
  const [chunk, setChunk] = useState(1);
  const [folded, setFolded] = useState<ReadonlySet<string> | null>(null);
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const [crit, setCrit] = useState(false);
  const [zoom, setZoom] = useState<number | undefined>(undefined);
  const read = useWorkChunk(projectId, query, chunk);
  const items = read.items;
  const chunks = Math.max(1, Math.ceil(read.total / CHUNK));
  const today = todayNumber();

  // 사람이 접거나 펴기 전에는 — 한 장에 다 들면 모두 펴고, 넘치면 맨 위 묶음을 접어 둔다
  const closed = useMemo(
    () => folded ?? (items && read.total > CHUNK ? topGroups(items) : new Set<string>()),
    [folded, items, read.total],
  );
  const counts = useMemo(() => phaseCounts(items ?? []), [items]);
  const rows = useMemo(
    () => (items ? withPhaseHeads(ganttRows(items, closed, today), counts, closed) : []),
    [items, closed, today, counts],
  );
  const deps = useMemo(() => dependencyLines(items ?? []), [items]);
  const critical = useMemo(
    () => (crit ? criticalPath(items ?? [], deps.lines) : new Set<string>()),
    [crit, items, deps],
  );
  const graph = useMemo(
    () => (items && view === 'net' ? networkGraph(items, members, opened) : null),
    [items, view, members, opened],
  );
  const mine = useMemo(
    () =>
      new Set(
        mineId
          ? (items ?? []).filter((item) => item.assignee?.member_id === mineId).map((i) => i.id)
          : [],
      ),
    [items, mineId],
  );

  if (read.isError)
    return (
      <ErrorState
        error={read.error}
        title="일정을 불러오지 못했습니다"
        onRetry={() => void read.refetch()}
      />
    );
  if (!items) return <p className="text-md text-text-subtle">읽는 중입니다</p>;

  const first = (chunk - 1) * CHUNK + 1;
  const turn = (next: number) => {
    setChunk(next);
    setFolded(null);
    setOpened(new Set());
    onSelect(null);
  };
  const fold = (id: string) => {
    const next = new Set(closed);
    if (!next.delete(id)) next.add(id);
    setFolded(next);
  };
  const hiddenBoxes = graph
    ? [...graph.folded.values()].reduce((sum, ids) => sum + ids.length, 0)
    : 0;

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <p className="text-md text-text-muted">
        {view === 'gantt'
          ? `작업 ${items.length}건 가운데 ${rows.filter((row) => !row.phaseHead).length}줄 · 선 ${deps.lines.length}`
          : `작업 ${items.length}건 · 선 ${deps.lines.length}`}
        {mineId ? ` · 내 담당 ${mine.size}건을 도드라지게` : ''} — 줄이나 상자를 고르면 옆 상자에서
        기간과 선행을 고칩니다. 같은 내용을 표로 읽으려면{' '}
        <button type="button" className="text-text-link underline" onClick={onTable}>
          보기 「표」
        </button>
        로 갑니다.
      </p>
      {chunks > 1 ? (
        <div className="flex flex-wrap items-center gap-2 text-md" aria-live="polite">
          <span>
            그림 {chunk} / {chunks}장 — 모두 {read.total}건 가운데 {first}–
            {first + items.length - 1}
          </span>
          <Button disabled={chunk === 1} onClick={() => turn(chunk - 1)}>
            앞 장
          </Button>
          <Button disabled={chunk === chunks} onClick={() => turn(chunk + 1)}>
            다음 장
          </Button>
          <span className="text-text-muted">한 장에 {CHUNK}건까지 그립니다</span>
        </div>
      ) : null}
      <div className="flex flex-wrap items-center gap-3 text-md">
        <Checkbox
          data-design-id="PG-SCH-01:crit"
          label="임계 경로"
          checked={crit}
          onChange={(event) => setCrit(event.target.checked)}
        />
        {crit ? (
          <span className="text-text-muted" role="status">
            {critical.size
              ? `끝 날짜를 정하는 가장 긴 줄기 — 작업 ${critical.size}건(이 장에서 날짜와 선이 있는 작업으로 셈)`
              : '이 장에는 날짜가 있는 작업을 잇는 선이 없어 셈할 줄기가 없습니다'}
          </span>
        ) : null}
      </div>
      {deps.outside ? (
        <p className="text-md text-text-muted">
          이 장에 없는 앞 작업으로 가는 선 {deps.outside}개는 그리지 않았습니다 — 작업 상세의 선후
          작업 탭에서 봅니다.
        </p>
      ) : null}
      {view === 'gantt' ? (
        <WorkGantt
          rows={rows}
          lines={deps.lines}
          {...(crit ? { critical } : {})}
          members={members}
          mineId={mineId}
          selectedId={selectedId}
          onSelect={(id) => onSelect(selectedId === id ? null : id)}
          onFold={fold}
          today={today}
          emptyText={emptyText}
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
          {!query.phase && items.length > 40 && counts.size > 1 ? (
            <p className="flex flex-wrap items-center gap-2 text-md text-text-muted">
              상자가 많아 글자가 작으면 단계 하나만 봅니다:
              {PHASES.filter((phase) => counts.has(phase)).map((phase) => (
                <Button key={phase} onClick={() => onPhase(phase)}>
                  {phaseLabel(phase)} {counts.get(phase)}
                </Button>
              ))}
            </p>
          ) : null}
          {items.length ? (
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
                else onSelect(id);
              }}
              {...(crit && critical.size
                ? { highlight: critical }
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
            이름에 종류가 적혀 있습니다). 선행은 상자를 고른 뒤 옆 상자에서 잇고, 끊기는 작업 상세의
            선후 작업 탭에서 합니다.
          </p>
        </>
      ) : null}
    </div>
  );
}
