import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router';

import type {
  ArchitectureElement,
  ArchitectureRelation,
} from '../../../shared/api/generated/types.gen';
import { cn } from '../../../shared/lib/cn';
import { Skeleton } from '../../../shared/ui/base/skeleton';
import { StatusBadge } from '../../../shared/ui/base/status-badge';
import { RelationGraph } from '../../../shared/ui/relation-graph';
import { Segmented } from './segmented';
import { ErrorState } from '../../../shared/ui/state/state-panel';
import { TrashConfirm, TrashList, trashSummary } from '../../foundation/records';
import { useViewWithTech } from '../api/architecture';
import { useCanWriteArchitecture } from '../api/write';
import {
  graphOf,
  shapeGraph,
  keep,
  kindText,
  matches,
  ONLY,
  VIEWS,
  type Only,
  type ViewId,
} from '../model/architecture';
import type { ElementKind } from '../model/write-screens';
import { isElementKind } from '../model/write-screens';
import { ElementWritePanel } from './element-write';
import { RelationWritePanel } from './relation-write';
import { useConditionParams } from '../../../shared/ui/list-conditions/use-condition-params';

const CELL =
  'border-b border-surface-divider px-3 py-2 align-top break-keep [overflow-wrap:anywhere]';
const HEAD =
  'border-b border-surface-border bg-table-header-bg px-3 py-2 text-left font-semibold whitespace-nowrap';

const MODES = [
  { id: 'figure', label: '그림' },
  { id: 'table', label: '표' },
] as const;

/** 범례 — 종류는 글로도 적는다(색만으로 가르지 않음) */
const LEGEND: ReadonlyArray<{ label: string; className: string }> = [
  { label: '사람', className: 'border-tone-info-border bg-tone-info-bg' },
  { label: '대상 시스템', className: 'border-brand-primary bg-state-selected' },
  { label: '바깥 시스템', className: 'border-tone-neutral-border bg-tone-neutral-bg' },
  { label: '컨테이너', className: 'border-tone-progress-border bg-surface-raised' },
  { label: '저장(DB · 큐 · 파일)', className: 'border-tone-review-border bg-tone-review-bg' },
  { label: '배포 노드', className: 'border-surface-border-strong bg-surface-raised' },
];

/** 열려 있는 쓰기 옆 패널 — 요소 · 관계 */
type Writing =
  | { type: 'element'; id?: string; kind?: ElementKind }
  | { type: 'relation'; id?: string; from?: string }
  | null;

/** 휴지통으로 옮기려고 확인을 묻는 기록 */
type Removing = { id: string; no: string; title: string; version: number } | null;

const BUTTON =
  'rounded-md border border-surface-border-strong bg-surface-raised px-2 py-1 text-md hover:bg-state-hover';

/**
 * 아키텍처 뷰 — 맥락 · 컨테이너 · 배포 그림과 같은 내용의 표. 상자를 고르면 오른쪽에 이웃이 보이고, 선의 번호는 아래 관계 표의 번호다.
 * 요소 · 관계는 쓰기 권한이 있을 때 더하고 고치고 휴지통에 넣고 되살린다(옆 패널). 그림 배치 저장은 두지 않는다.
 */
export function ArchitectureViewsPage({ projectId, view }: { projectId: string; view: ViewId }) {
  const navigate = useNavigate();
  const [params, setParams] = useConditionParams();
  const mode = params.get('mode') === 'table' ? 'table' : 'figure';
  const env = view === 'deployment' ? (params.get('env') ?? '') : '';
  const only = (ONLY as readonly string[]).includes(params.get('only') ?? '')
    ? (params.get('only') as Only)
    : '전부';
  const [keyword, setKeyword] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  /** 중심 보기 1단계의 중심 · 펼친 접은 묶음 */
  const [center, setCenter] = useState<string | null>(null);
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set());
  const query = useViewWithTech(projectId, view, env || undefined);
  const data = query.data;
  const canWrite = useCanWriteArchitecture(projectId);
  const [writing, setWriting] = useState<Writing>(null);
  const [removing, setRemoving] = useState<Removing>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  /** 새 패널을 열 때 앞 저장의 알림을 지운다 — 남아 있으면 이번 것이 저장된 줄 안다 */
  const openWriting = (next: Writing) => {
    setNotice(null);
    setWriting(next);
  };
  const bin = params.get('bin') === '1';
  const setParam = (name: string, value: string, empty: string) => {
    const next = new URLSearchParams(params);
    if (value === empty) next.delete(name);
    else next.set(name, value);
    setParams(next, { replace: true });
  };

  const elements = useMemo(
    () => (data?.elements ?? []).filter((e) => keep(only, e, data?.relations ?? [])),
    [data, only],
  );
  const shownIds = useMemo(() => new Set(elements.map((e) => e.id)), [elements]);
  const relations = useMemo(
    () => (data?.relations ?? []).filter((r) => shownIds.has(r.from_id) && shownIds.has(r.to_id)),
    [data, shownIds],
  );
  const graph = useMemo(
    () => shapeGraph(graphOf(view, elements, relations), { center, open }),
    [view, elements, relations, center, open],
  );
  const pick = (id: string | null) => {
    // 접은 묶음을 누르면 그 묶음만 펼친다
    if (id?.startsWith('fold:')) {
      setOpen(new Set([id]));
      setSelected(null);
      return;
    }
    setSelected(id);
  };
  const hits = useMemo(
    () => new Set(elements.filter((e) => matches(e, keyword)).map((e) => e.id)),
    [elements, keyword],
  );
  const byId = useMemo(() => new Map((data?.elements ?? []).map((e) => [e.id, e])), [data]);
  const number = (r: ArchitectureRelation) => relations.indexOf(r) + 1;
  const picked = selected ? (byId.get(selected) ?? null) : null;
  const viewLabel = VIEWS.find((v) => v.id === view)?.label ?? '';

  const head = (
    <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2">
      <h2 data-design-id="PG-DSN-02:title" className="text-xl font-bold text-text-strong">
        아키텍처 뷰
      </h2>
      <span className="text-md text-text-muted">
        {viewLabel} · 요소 {data ? elements.length : '…'} · 관계 {data ? relations.length : '…'}
      </span>
    </div>
  );

  const tools = (
    <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2">
      <Segmented
        label="뷰"
        designId="PG-DSN-02:view"
        items={VIEWS}
        value={view}
        onChange={(next) => {
          setSelected(null);
          setCenter(null);
          setOpen(new Set());
          void navigate(
            '/projects/' +
              encodeURIComponent(projectId) +
              '/architecture/views/' +
              next +
              (mode === 'table' ? '?mode=table' : ''),
          );
        }}
      />
      <Segmented
        label="보기"
        designId="PG-DSN-02:mode"
        items={MODES}
        value={mode}
        onChange={(next) => setParam('mode', next, 'figure')}
      />
      <label className="flex items-center gap-2 text-md text-text-muted">
        찾기
        <input
          data-design-id="PG-DSN-02:kw"
          type="search"
          value={keyword}
          onChange={(event) => setKeyword(event.target.value)}
          placeholder="번호 · 이름 · 기술"
          className="input w-52 rounded-md border border-surface-border-strong bg-surface-raised px-2 py-1 text-text-default"
        />
      </label>
      {view === 'deployment' ? (
        <label className="flex items-center gap-2 text-md text-text-muted">
          환경
          <select
            data-design-id="PG-DSN-02:env"
            value={env}
            onChange={(event) => setParam('env', event.target.value, '')}
            className="rounded-md border border-surface-border-strong bg-surface-raised px-2 py-1 text-text-default"
          >
            <option value="">전부</option>
            {(data?.environments ?? []).map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <label className="flex items-center gap-2 text-md text-text-muted">
        빠진 것만
        <select
          data-design-id="PG-DSN-02:only"
          value={only}
          onChange={(event) => setParam('only', event.target.value, '전부')}
          className="rounded-md border border-surface-border-strong bg-surface-raised px-2 py-1 text-text-default"
        >
          {ONLY.map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </select>
      </label>
      {mode === 'figure' && (selected || center) ? (
        <button
          type="button"
          onClick={() => setCenter(center ? null : selected)}
          className="rounded-md border border-surface-border-strong bg-surface-raised px-2 py-1 text-md hover:bg-state-hover"
        >
          {center ? '전체 보기' : '고른 요소 중심 보기'}
        </button>
      ) : null}
      {keyword.trim() ? (
        <span className="text-md text-text-muted" role="status">
          맞는 요소 {hits.size}
        </span>
      ) : null}
      {canWrite ? (
        <span className="ml-auto flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-design-id="PG-DSN-02:b-new"
            className={BUTTON}
            onClick={() => {
              setRemoving(null);
              openWriting({
                type: 'element',
                kind:
                  view === 'deployment' ? '배포 노드' : view === 'context' ? '사람' : '컨테이너',
              });
            }}
          >
            요소 더하기
          </button>
          <button
            type="button"
            data-design-id="PG-DSN-02:b-rel"
            className={BUTTON}
            onClick={() => {
              setRemoving(null);
              openWriting({ type: 'relation' });
            }}
          >
            관계 더하기
          </button>
          <button
            type="button"
            aria-pressed={bin}
            className={cn(BUTTON, bin && 'bg-state-selected')}
            onClick={() => {
              setWriting(null);
              setRemoving(null);
              setParam('bin', bin ? '' : '1', '');
            }}
          >
            휴지통{bin ? ' 닫기' : ''}
          </button>
        </span>
      ) : null}
    </div>
  );

  // 늦게 끝난 저장이 그 사이 연 다른 패널을 닫지 않는다 — 저장한 그 패널일 때만 닫는다
  const done = (target: Writing, text: string, ok = true) => {
    setWriting((current) => (current === target ? null : current));
    setNotice({ ok, text });
  };
  const panel =
    writing?.type === 'element' ? (
      <ElementWritePanel
        key={writing.id ?? `new:${writing.kind}`}
        projectId={projectId}
        recordId={writing.id}
        initialKind={writing.kind}
        onClose={() => setWriting(null)}
        onSaved={(_, warning) => done(writing, warning ?? '저장했습니다', !warning)}
      />
    ) : writing?.type === 'relation' ? (
      <RelationWritePanel
        key={writing.id ?? 'new'}
        projectId={projectId}
        recordId={writing.id}
        initialFrom={writing.from ?? picked?.id}
        onClose={() => setWriting(null)}
        onSaved={() => done(writing, '저장했습니다')}
      />
    ) : null;
  const confirm = removing ? (
    <TrashConfirm
      projectId={projectId}
      targets={[removing]}
      onCancel={() => setRemoving(null)}
      onDone={(results) => {
        setRemoving(null);
        setSelected(null);
        const summary = trashSummary(results);
        setNotice(
          summary.failed
            ? { ok: false, text: summary.failed }
            : { ok: true, text: summary.done ?? '' },
        );
      }}
    />
  ) : null;
  const message = notice ? (
    <p
      role={notice.ok ? 'status' : 'alert'}
      className={cn('mb-3', notice.ok ? 'text-tone-success-fg' : 'text-tone-danger-fg')}
    >
      {notice.text}
    </p>
  ) : null;

  if (query.isError && !data) {
    return (
      <div data-screen-id="PG-DSN-02">
        {head}
        <ErrorState
          error={query.error}
          title="아키텍처 뷰를 불러오지 못했습니다"
          onRetry={() => void query.refetch()}
          retrying={query.isFetching}
        />
      </div>
    );
  }

  const relationTable = (
    <section aria-labelledby="arch-relations" className="min-w-0">
      <h3 id="arch-relations" className="mb-2 text-lg font-bold text-text-strong">
        관계 표 <span className="text-md font-normal text-text-muted">{relations.length}</span>
      </h3>
      <div className="overflow-x-auto rounded-card border border-surface-border bg-surface-raised">
        <table data-design-id="PG-DSN-02:t-rel" className="w-full border-collapse text-md">
          <thead>
            <tr>
              <th scope="col" className={HEAD + ' w-14'}>
                번호
              </th>
              <th scope="col" className={HEAD}>
                출발
              </th>
              <th scope="col" className={HEAD}>
                도착
              </th>
              <th scope="col" className={HEAD}>
                주고받는 것
              </th>
              <th scope="col" className={HEAD}>
                방향
              </th>
              <th scope="col" className={HEAD}>
                기술
              </th>
              {canWrite ? (
                <th scope="col" className={HEAD}>
                  작업
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {relations.length ? (
              relations.map((r) => {
                const on = selected !== null && (r.from_id === selected || r.to_id === selected);
                return (
                  <tr key={r.id + r.from_id + r.to_id} className={on ? 'bg-state-selected' : ''}>
                    <td className={CELL + ' font-mono'}>{number(r)}</td>
                    <td className={CELL}>{byId.get(r.from_id)?.title}</td>
                    <td className={CELL}>{byId.get(r.to_id)?.title}</td>
                    <td className={CELL}>
                      {r.what ?? <span className="text-text-muted">미정</span>}
                      {r.merged > 1 ? (
                        <span className="ml-1 text-sm text-text-muted">(관계 {r.merged}건)</span>
                      ) : null}
                    </td>
                    <td className={CELL}>
                      {r.dir ?? <span className="text-text-muted">미정</span>}
                    </td>
                    <td className={CELL}>
                      {r.tech ?? <span className="text-text-muted">미정</span>}
                    </td>
                    {canWrite ? (
                      <td className={CELL + ' whitespace-nowrap'}>
                        <button
                          type="button"
                          className="mr-2 text-text-link underline"
                          aria-label={`관계 ${number(r)} 편집`}
                          onClick={() => {
                            setRemoving(null);
                            openWriting({ type: 'relation', id: r.id });
                          }}
                        >
                          편집
                        </button>
                        <button
                          type="button"
                          className="text-text-link underline"
                          aria-label={`관계 ${number(r)} 삭제`}
                          onClick={() => {
                            setWriting(null);
                            setRemoving({
                              id: r.id,
                              no: r.no,
                              title: `${byId.get(r.from_id)?.title ?? ''} → ${byId.get(r.to_id)?.title ?? ''}`,
                              version: r.version,
                            });
                          }}
                        >
                          삭제
                        </button>
                      </td>
                    ) : null}
                  </tr>
                );
              })
            ) : (
              <tr>
                <td colSpan={canWrite ? 7 : 6} className={CELL + ' py-4 text-text-muted'}>
                  {elements.length
                    ? '요소 사이 통신 관계가 없습니다 — 미정'
                    : '관계가 아직 없습니다'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );

  return (
    <div data-screen-id="PG-DSN-02">
      {head}
      {tools}
      <p
        data-design-id="PG-DSN-02:legend"
        className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-md text-text-muted"
      >
        {LEGEND.map((item) => (
          <span key={item.label} className="inline-flex items-center gap-1">
            <i
              aria-hidden="true"
              className={cn('inline-block size-3 rounded-sm border', item.className)}
            />
            {item.label}
          </span>
        ))}
        <span>선의 번호 = 관계 표의 번호 · 점선 상자 = 띠(무리)</span>
        <span>미정 표지 = 기술 칸이 빔</span>
      </p>
      {message}
      {confirm}
      {bin ? (
        <div className="flex flex-col gap-4">
          <TrashList
            projectId={projectId}
            kind="아키텍처 요소"
            label="휴지통의 요소"
            canWrite={canWrite}
            page={1}
            size={25}
            onPage={() => undefined}
          />
          <TrashList
            projectId={projectId}
            kind="아키텍처 관계"
            label="휴지통의 관계"
            canWrite={canWrite}
            page={1}
            size={25}
            onPage={() => undefined}
          />
        </div>
      ) : !data ? (
        <div role="status" aria-label="불러오는 중">
          <Skeleton className="h-80 w-full" />
        </div>
      ) : !data.elements.length ? (
        <div className="grid gap-4 desktop:grid-cols-[minmax(0,1fr)_20rem]">
          <p className="rounded-card border border-surface-border bg-surface-raised p-6 text-text-default">
            요소가 아직 없습니다 — 시스템과 바깥 것을 먼저 적으면 그림이 그려집니다
            {canWrite ? ' (위의 「요소 더하기」로 적습니다)' : ''}
          </p>
          {panel}
        </div>
      ) : mode === 'figure' ? (
        <div className="flex flex-col gap-4">
          {graph.over ? (
            <p
              role="status"
              className="rounded-card border border-tone-warning-border bg-tone-warning-bg p-3 text-md text-tone-warning-fg"
            >
              요소가 많아 그림을 다 그리지 않습니다 — 표 보기나 요소를 골라 중심 보기로 봅니다
            </p>
          ) : null}
          {/* 그림이 넓게 — 이웃 패널은 요소를 고를 때만 연다(목업과 같음) */}
          <div
            className={cn(
              'grid gap-4',
              (picked || panel) && 'desktop:grid-cols-[minmax(0,1fr)_20rem]',
            )}
          >
            <RelationGraph
              designId="PG-DSN-02:d-view"
              title={`${viewLabel} 뷰 그림`}
              nodes={graph.nodes}
              edges={graph.edges}
              bands={graph.bands}
              orientation={view === 'deployment' ? 'columns' : 'rows'}
              selected={selected}
              onSelect={pick}
              highlight={hits}
            />
            {panel ??
              (picked ? (
                <Neighbors
                  picked={picked}
                  relations={relations}
                  byId={byId}
                  number={number}
                  onPick={setSelected}
                  onEdit={
                    canWrite && isElementKind(picked.kind)
                      ? () => {
                          setRemoving(null);
                          openWriting({ type: 'element', id: picked.id });
                        }
                      : undefined
                  }
                  onRelate={
                    canWrite
                      ? () => {
                          setRemoving(null);
                          openWriting({ type: 'relation', from: picked.id });
                        }
                      : undefined
                  }
                  onRemove={
                    canWrite && isElementKind(picked.kind)
                      ? () => {
                          setWriting(null);
                          setRemoving({
                            id: picked.id,
                            no: picked.no,
                            title: picked.title,
                            version: picked.version,
                          });
                        }
                      : undefined
                  }
                />
              ) : null)}
          </div>
          {relationTable}
        </div>
      ) : (
        <div className={cn('grid gap-4', panel && 'desktop:grid-cols-[minmax(0,1fr)_20rem]')}>
          <div className="flex min-w-0 flex-col gap-4">
            <ElementTable
              elements={elements}
              hits={hits}
              onPick={setSelected}
              selected={selected}
              onEdit={
                canWrite
                  ? (element) => {
                      setRemoving(null);
                      openWriting({ type: 'element', id: element.id });
                    }
                  : undefined
              }
              onRemove={
                canWrite
                  ? (element) => {
                      setWriting(null);
                      setRemoving({
                        id: element.id,
                        no: element.no,
                        title: element.title,
                        version: element.version,
                      });
                    }
                  : undefined
              }
            />
            {view === 'container' ? <AppTable elements={elements} /> : null}
            {relationTable}
          </div>
          {panel}
        </div>
      )}
    </div>
  );
}

/** 고른 요소의 이웃 — 무엇(보냄 · 받음과 주고받는 것) · 이름. 이름을 누르면 그 이웃을 고른다 */
function Neighbors({
  picked,
  relations,
  byId,
  number,
  onPick,
  onEdit,
  onRelate,
  onRemove,
}: {
  picked: ArchitectureElement | null;
  relations: readonly ArchitectureRelation[];
  byId: ReadonlyMap<string, ArchitectureElement>;
  number: (r: ArchitectureRelation) => number;
  onPick: (id: string) => void;
  /** 쓰기 권한이 있을 때만 — 이 요소를 고치고, 이 요소에서 관계를 잇고, 휴지통에 넣는다 */
  onEdit?: () => void;
  onRelate?: () => void;
  onRemove?: () => void;
}) {
  const near = picked
    ? relations.filter((r) => r.from_id === picked.id || r.to_id === picked.id)
    : [];
  return (
    <aside
      aria-labelledby="arch-neighbors"
      className="flex min-w-0 flex-col gap-3 rounded-card border border-surface-border bg-surface-raised p-4"
    >
      <h3 id="arch-neighbors" className="text-lg font-bold text-text-strong">
        고른 요소의 이웃
      </h3>
      {!picked ? (
        <p className="text-md text-text-muted">
          그림이나 표에서 요소를 고르면 이어진 것이 보입니다
        </p>
      ) : (
        <>
          <dl className="grid grid-cols-[max-content_1fr] gap-x-3 gap-y-1 text-md">
            <dt className="text-text-muted">이름</dt>
            <dd className="font-semibold text-text-strong">
              {picked.title} <span className="font-mono text-sm text-text-muted">{picked.no}</span>
            </dd>
            <dt className="text-text-muted">종류</dt>
            <dd>{kindText(picked)}</dd>
            <dt className="text-text-muted">기술</dt>
            <dd>{picked.tech ?? <span className="text-text-muted">미정</span>}</dd>
            {picked.resp ? (
              <>
                <dt className="text-text-muted">책임</dt>
                <dd className="break-keep">{picked.resp}</dd>
              </>
            ) : null}
            {picked.env ? (
              <>
                <dt className="text-text-muted">환경</dt>
                <dd>{picked.env}</dd>
              </>
            ) : null}
            <dt className="text-text-muted">현행 · 목표</dt>
            <dd>{picked.phase}</dd>
          </dl>
          {onEdit || onRelate || onRemove ? (
            <div className="flex flex-wrap gap-2">
              {onEdit ? (
                <button
                  type="button"
                  data-design-id="PG-DSN-02:b-nbedit"
                  className={BUTTON}
                  onClick={onEdit}
                >
                  이 요소 편집
                </button>
              ) : null}
              {onRelate ? (
                <button type="button" className={BUTTON} onClick={onRelate}>
                  이 요소에서 관계 더하기
                </button>
              ) : null}
              {onRemove ? (
                <button type="button" className={BUTTON} onClick={onRemove}>
                  삭제
                </button>
              ) : null}
            </div>
          ) : null}
          <table data-design-id="PG-DSN-02:t-nb" className="w-full border-collapse text-md">
            <caption className="sr-only">고른 요소의 이웃</caption>
            <thead>
              <tr>
                <th scope="col" className={HEAD}>
                  무엇
                </th>
                <th scope="col" className={HEAD}>
                  이름
                </th>
              </tr>
            </thead>
            <tbody>
              {near.length ? (
                near.map((r) => {
                  const out = r.from_id === picked.id;
                  const other = byId.get(out ? r.to_id : r.from_id);
                  return (
                    <tr key={r.id + r.from_id + r.to_id}>
                      <td className={CELL}>
                        <span className="font-mono text-sm text-text-muted">{number(r)} </span>
                        {out ? '보냄' : '받음'}
                        {r.what ? ' — ' + r.what : ''}
                      </td>
                      <td className={CELL}>
                        {other ? (
                          <button
                            type="button"
                            onClick={() => onPick(other.id)}
                            className="text-left text-text-link underline"
                          >
                            {other.title}
                          </button>
                        ) : null}
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={2} className={CELL + ' text-text-muted'}>
                    이어진 것 없음
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </>
      )}
    </aside>
  );
}

function ElementTable({
  elements,
  hits,
  selected,
  onPick,
  onEdit,
  onRemove,
}: {
  elements: readonly ArchitectureElement[];
  hits: ReadonlySet<string>;
  selected: string | null;
  onPick: (id: string) => void;
  /** 쓰기 권한이 있을 때만 */
  onEdit?: (element: ArchitectureElement) => void;
  onRemove?: (element: ArchitectureElement) => void;
}) {
  return (
    <section aria-labelledby="arch-elements" className="min-w-0">
      <h3 id="arch-elements" className="mb-2 text-lg font-bold text-text-strong">
        요소 표 <span className="text-md font-normal text-text-muted">{elements.length}</span>
      </h3>
      <div className="overflow-x-auto rounded-card border border-surface-border bg-surface-raised">
        <table data-design-id="PG-DSN-02:t-el" className="w-full border-collapse text-md">
          <thead>
            <tr>
              {[
                '번호',
                '이름',
                '종류',
                '설명',
                '현행 · 목표',
                '기술',
                '책임',
                '상태',
                '버전',
                ...(onEdit ? ['작업'] : []),
              ].map((name) => (
                <th key={name} scope="col" className={HEAD}>
                  {name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {elements.map((e) => (
              <tr
                key={e.id}
                className={cn(
                  e.id === selected && 'bg-state-selected',
                  hits.has(e.id) && 'bg-state-match',
                )}
              >
                <td className={CELL + ' font-mono whitespace-nowrap'}>{e.no}</td>
                <td className={CELL + ' min-w-40'}>
                  <button
                    type="button"
                    onClick={() => onPick(e.id)}
                    className="text-left font-semibold text-text-link underline"
                  >
                    {e.title}
                  </button>
                </td>
                <td className={CELL + ' whitespace-nowrap'}>{kindText(e)}</td>
                <td className={CELL + ' min-w-56'}>{e.description ?? '—'}</td>
                <td className={CELL + ' whitespace-nowrap'}>{e.phase}</td>
                <td className={CELL}>{e.tech ?? <span className="text-text-muted">미정</span>}</td>
                <td className={CELL + ' min-w-48'}>{e.resp ?? '—'}</td>
                <td className={CELL}>
                  <StatusBadge tone={e.approved ? 'success' : 'neutral'}>
                    {e.approved ? '승인' : '초안'}
                  </StatusBadge>
                </td>
                <td className={CELL + ' font-mono'}>{e.version}</td>
                {onEdit ? (
                  <td className={CELL + ' whitespace-nowrap'}>
                    <button
                      type="button"
                      className="mr-2 text-text-link underline"
                      aria-label={`${e.title} 편집`}
                      onClick={() => onEdit(e)}
                    >
                      편집
                    </button>
                    {onRemove ? (
                      <button
                        type="button"
                        className="text-text-link underline"
                        aria-label={`${e.title} 삭제`}
                        onClick={() => onRemove(e)}
                      >
                        삭제
                      </button>
                    ) : null}
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** 앱 구성 — 따로 배포되는 컨테이너. 폴더 · 기술 선택 수 · 모듈 수는 패키지 구조 조회가 열리면 채운다 */
function AppTable({ elements }: { elements: readonly ArchitectureElement[] }) {
  const apps = elements.filter((e) => e.kind === '컨테이너');
  return (
    <section aria-labelledby="arch-apps" className="min-w-0">
      <h3 id="arch-apps" className="mb-2 text-lg font-bold text-text-strong">
        앱 구성 표 <span className="text-md font-normal text-text-muted">{apps.length}</span>
      </h3>
      <div className="overflow-x-auto rounded-card border border-surface-border bg-surface-raised">
        <table data-design-id="PG-DSN-02:t-app" className="w-full border-collapse text-md">
          <thead>
            <tr>
              {['앱', '종류', '기술', '책임'].map((name) => (
                <th key={name} scope="col" className={HEAD}>
                  {name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {apps.length ? (
              apps.map((e) => (
                <tr key={e.id}>
                  <td className={CELL + ' font-semibold'}>{e.title}</td>
                  <td className={CELL}>{e.ckind ?? '—'}</td>
                  <td className={CELL}>
                    {e.tech ?? <span className="text-text-muted">미정</span>}
                  </td>
                  <td className={CELL}>{e.resp ?? '—'}</td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={4} className={CELL + ' text-text-muted'}>
                  따로 배포되는 앱이 아직 없습니다
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
