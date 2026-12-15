import { useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';

import { HttpError } from '../../../shared/api/http-error';
import { canWriteKind, useProjectPermissions } from '../../../shared/api/use-project-permissions';
import type { RecordView } from '../../../shared/api/generated/types.gen';
import { cn } from '../../../shared/lib/cn';
import { Button } from '../../../shared/ui/base/button';
import { Skeleton } from '../../../shared/ui/base/skeleton';
import { DataTable } from '../../../shared/ui/data-grid/data-table';
import { MatrixGrid } from '../../../shared/ui/matrix/matrix-grid';
import { ErrorState, NotFoundState } from '../../../shared/ui/state/state-panel';
import { TrashList } from '../../foundation/records';
import {
  useDesignRecord,
  useDesignRecords,
  useDetailedSummary,
  useModuleSpec,
} from '../api/design';
import { useAllRecords, type WriteOutcome } from '../api/detailed-writes';
import {
  DETAILED_TABS,
  detailedTab,
  lines,
  orUnset,
  recordValues,
  stateEventTable,
  type DetailedTab,
  type StateLine,
  type TransitionLine,
} from '../model/detailed';
import { packagePath, type Element } from '../model/detailed-write';
import { findModules, moduleRows } from '../model/module-spec';
import { fragmentsAt, sequenceDraft, type Message } from '../model/sequence';
import { ModuleSpecSections } from './module-spec-card';
import { ModuleSpecPanel } from './module-spec-panel';
import { ProgramPanel, useElements } from './program-panel';
import { SequenceDiagram } from './sequence-diagram';
import { SequencePanel } from './sequence-panel';
import { StateMachinePanel } from './state-machine-panel';
import { useConditionParams } from '../../../shared/ui/list-conditions/use-condition-params';

/** 카드 머리의 설계 항목 ID */
const PROGRAM_CARD = { title: 'PG-DSN-40-D3:title', close: 'PG-DSN-40-D3:b-close' };
const SEQUENCE_CARD = { title: 'PG-DSN-40-D1:title', close: 'PG-DSN-40-D1:b-close' };
const STATE_CARD = { title: 'PG-DSN-40-D2:title', close: 'PG-DSN-40-D2:b-close' };
const MODULE_CARD = { title: 'PG-DSN-40-D5:title', close: 'PG-DSN-40-D5:b-close' };

type Summary = NonNullable<ReturnType<typeof useDetailedSummary>['data']>;
type Check = Summary['checks'][number];

const INPUT =
  'h-9 w-64 rounded-md border border-surface-border-strong bg-surface-raised px-2 text-md text-text-default';
const PAPER_CELL = 'border border-paper-border px-2 py-1.5 text-left align-top break-keep';
const PAPER_HEAD =
  'border border-paper-border bg-paper-header-bg px-2 py-1.5 text-left font-bold break-keep';

/** 수 칸 하나 — 이름과 값(누르면 그 값의 주인 화면) */
function Tile({
  label,
  value,
  to,
  designId,
}: {
  label: string;
  value: number | undefined;
  to?: string;
  designId?: string;
}) {
  const body = (
    <>
      <dt className="text-sm text-text-muted">{label}</dt>
      <dd className="text-xl font-bold text-text-strong">{value ?? 0}</dd>
    </>
  );
  return to ? (
    <Link
      to={to}
      data-design-id={designId}
      className="block rounded-card border border-surface-border bg-surface-raised px-3 py-2 hover:bg-state-hover"
    >
      <dl>{body}</dl>
    </Link>
  ) : (
    <dl
      data-design-id={designId}
      className="rounded-card border border-surface-border bg-surface-raised px-3 py-2"
    >
      {body}
    </dl>
  );
}

/** 카드의 읽기 칸 — 이름과 값(비면 「미정」) */
function Field({ label, value }: { label: string; value: unknown }) {
  return (
    <div className="flex flex-col gap-0.5 border-b border-surface-divider py-2 tablet:flex-row tablet:gap-3">
      <dt className="w-28 shrink-0 text-text-muted">{label}</dt>
      <dd
        className={cn(
          'break-keep whitespace-pre-line',
          orUnset(value) === '미정' ? 'text-text-subtle' : 'text-text-default',
        )}
      >
        {orUnset(value)}
      </dd>
    </div>
  );
}

/** 찾기 칸 — 100자까지, 앞뒤 빈칸은 지운다 */
function Find({
  value,
  onChange,
  placeholder,
  designId,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  designId?: string;
}) {
  return (
    <label className="flex items-center gap-2">
      <span className="text-md text-text-muted">찾기</span>
      <input
        data-design-id={designId}
        className={INPUT}
        value={value}
        maxLength={100}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}

function Card({
  title,
  children,
  onClose,
  ids,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  ids: { title: string; close: string };
}) {
  return (
    <section
      aria-label={title}
      className="rounded-card border border-surface-border bg-surface-raised"
    >
      <header className="flex items-center gap-2 border-b border-surface-border px-4 py-2">
        <h3 data-design-id={ids.title} className="min-w-0 flex-1 font-bold text-text-strong">
          {title}
        </h3>
        <button
          type="button"
          data-design-id={ids.close}
          onClick={onClose}
          className="rounded-md border border-surface-border-strong px-2 py-0.5 text-md hover:bg-state-hover"
        >
          닫기
        </button>
      </header>
      <div className="px-4 py-3">{children}</div>
    </section>
  );
}

/** 프로그램이 놓인 패키지 경로 — 모듈 · 계층(또는 예외 폴더)으로 계산하고, 못 하면 빈 글 */
function pathOf(elements: ReadonlyMap<string, Element> | undefined, record: unknown): string {
  if (!elements) return '';
  const v = recordValues(record);
  const id = (key: string) => (typeof v[key] === 'string' ? (v[key] as string) : '');
  return packagePath(elements, id('pgm.module'), id('pgm.layer'), id('pgm.exc_folder')).path ?? '';
}

/** 만들기 · 고치기 · 휴지통을 두 목록이 함께 다루는 상태 */
function useWriting(
  projectId: string,
  kind: '프로그램 설계' | '상태 전이' | '시퀀스' | '아키텍처 요소',
  onChanged: () => void,
) {
  const permissions = useProjectPermissions(projectId);
  const [picked, setPicked] = useState('');
  const [editing, setEditing] = useState<'new' | 'open' | null>(null);
  const [trash, setTrash] = useState(false);
  const [trashPage, setTrashPage] = useState(1);
  const [notice, setNotice] = useState('');
  return {
    canWrite: canWriteKind(permissions.data, kind),
    picked,
    editing,
    trash,
    trashPage,
    notice,
    setTrashPage,
    /** 편집 중에는 다른 기록으로 옮겨 가지 않는다 — 적은 것이 말없이 사라지지 않게 */
    pick: (id: string) => {
      if (editing) setNotice('편집을 마치거나 취소한 뒤 다른 기록을 고릅니다');
      else {
        setPicked(id);
        setNotice('');
      }
    },
    create: () => {
      setPicked('');
      setEditing('new');
      setTrash(false);
      setNotice('');
    },
    edit: () => {
      setEditing('open');
      setNotice('');
    },
    cancel: () => setEditing(null),
    toggleTrash: () => {
      setTrash(!trash);
      setTrashPage(1);
      setNotice('');
    },
    saved: (outcome: WriteOutcome) => {
      setEditing(null);
      if (outcome.kind === 'saved') setPicked(outcome.recordId);
      setNotice(outcome.kind === 'saved' ? '저장했습니다' : '변경 요청을 올렸습니다');
      onChanged();
    },
    trashed: () => {
      setEditing(null);
      setPicked('');
      setNotice('휴지통으로 옮겼습니다');
      onChanged();
    },
    /** 복원했다는 알림은 휴지통 표가 낸다 */
    restored: () => {
      setNotice('');
      onChanged();
    },
  };
}

function WriteBar({
  writing,
  newLabel,
  newId,
  trashId,
}: {
  writing: ReturnType<typeof useWriting>;
  newLabel: string;
  newId: string;
  trashId: string;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {writing.canWrite ? (
        <Button
          variant="primary"
          data-design-id={newId}
          disabled={!!writing.editing}
          onClick={writing.create}
        >
          {newLabel}
        </Button>
      ) : null}
      <Button data-design-id={trashId} aria-pressed={writing.trash} onClick={writing.toggleTrash}>
        {writing.trash ? '목록 보기' : '휴지통'}
      </Button>
      <span role="status" className="text-md text-text-muted">
        {writing.notice}
      </span>
    </div>
  );
}

/** 프로그램 설계 — 왼쪽 목록(쪽 50) · 오른쪽 카드 */
function Programs({ projectId, onChanged }: { projectId: string; onChanged: () => void }) {
  const [keyword, setKeyword] = useState('');
  const [page, setPage] = useState(1);
  const [size, setSize] = useState<25 | 50 | 100>(50);
  const writing = useWriting(projectId, '프로그램 설계', () => {
    onChanged();
    void list.refetch();
    if (picked) void record.refetch();
  });
  const picked = writing.picked;
  const list = useDesignRecords(projectId, { kind: '프로그램 설계', keyword, page, size });
  const record = useDesignRecord(picked);
  const view = record.data;
  const { elements } = useElements(projectId, !!picked);
  if (list.isError) return <ErrorState error={list.error} onRetry={() => void list.refetch()} />;
  return (
    <div
      data-screen-id="PG-DSN-40-T3"
      className="grid gap-4 desktop:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]"
    >
      <div className="flex min-w-0 flex-col gap-2">
        <WriteBar
          writing={writing}
          newLabel="프로그램 만들기"
          newId="PG-DSN-40-T3:b-new"
          trashId="PG-DSN-40-T3:del"
        />
        {writing.trash ? (
          <TrashList
            projectId={projectId}
            kind="프로그램 설계"
            label="휴지통의 프로그램"
            canWrite={writing.canWrite}
            page={writing.trashPage}
            size={25}
            onPage={writing.setTrashPage}
            onRestored={writing.restored}
          />
        ) : null}
        <div className="flex flex-wrap items-center gap-3">
          <Find
            designId="PG-DSN-40-T3:kw"
            value={keyword}
            onChange={(v) => {
              setKeyword(v);
              setPage(1);
            }}
            placeholder="번호 · 이름"
          />
          <span
            data-design-id="PG-DSN-40-T3:n-hit"
            role="status"
            aria-live="polite"
            className="ml-auto text-md text-text-muted"
          >
            {list.data ? `${list.data.total}건` : ''}
          </span>
        </div>
        <div data-design-id="PG-DSN-40-T3:t-pgm">
          <DataTable<RecordView>
            label="프로그램 표"
            stack
            columns={[
              {
                key: 'no',
                header: '번호',
                className: 'whitespace-nowrap',
                cell: (r) => <span className="font-mono text-sm">{r.no}</span>,
              },
              {
                key: 'title',
                header: '이름',
                cell: (r) => (
                  <button
                    type="button"
                    onClick={() => writing.pick(r.id)}
                    className="text-left font-semibold break-all text-text-link hover:underline"
                  >
                    {r.title}
                  </button>
                ),
              },
              {
                key: 'state',
                header: '상태',
                className: 'whitespace-nowrap',
                cell: (r) => r.state,
              },
            ]}
            rows={list.data?.items}
            rowKey={(r) => r.id}
            selectedKey={picked}
            emptyText="맞는 프로그램 설계가 없습니다"
            emptyDesignId="PG-DSN-40-T3:empty"
            paging={
              list.data
                ? {
                    page,
                    size,
                    total: list.data.total,
                    showRange: true,
                    onPage: setPage,
                    sizes: [25, 50, 100],
                    onSize: (s) => {
                      setSize(s as 25 | 50 | 100);
                      setPage(1);
                    },
                  }
                : undefined
            }
          />
        </div>
      </div>
      <div className="min-w-0">
        {writing.editing === 'new' || (writing.editing && view) ? (
          <ProgramPanel
            key={writing.editing === 'new' ? 'new' : picked}
            projectId={projectId}
            record={writing.editing === 'new' ? undefined : view}
            onClose={writing.cancel}
            onSaved={writing.saved}
            onTrashed={writing.trashed}
          />
        ) : !picked ? (
          <p className="rounded-card border border-dashed border-surface-border px-4 py-10 text-center text-text-muted">
            왼쪽에서 프로그램을 고릅니다
          </p>
        ) : record.isPending ? (
          <Skeleton className="h-64" />
        ) : record.isError || !view ? (
          <ErrorState error={record.error} onRetry={() => void record.refetch()} />
        ) : (
          <Card
            title={`${view.no} ${view.title ?? ''}`}
            onClose={() => writing.pick('')}
            ids={PROGRAM_CARD}
          >
            {writing.canWrite ? (
              <div className="mb-2">
                <Button
                  data-design-id="PG-DSN-40-D3:b-edit"
                  disabled={record.isFetching}
                  onClick={writing.edit}
                >
                  편집
                </Button>
              </div>
            ) : null}
            <p data-design-id="PG-DSN-40-D3:status" className="mb-2 text-md text-text-muted">
              {view.state} · 버전 {view.version}
            </p>
            <dl data-design-id="PG-DSN-40-D3:d-read">
              <Field label="이름" value={view.title} />
              <Field label="종류" value={recordValues(view)['pgm.kind']} />
              <Field label="맡은 일" value={view.description} />
              <Field label="만들 때" value={recordValues(view)['pgm.when']} />
              <Field label="입력" value={recordValues(view)['pgm.input']} />
              <Field label="처리 로직" value={recordValues(view)['pgm.logic']} />
              <Field label="출력" value={recordValues(view)['pgm.output']} />
              <Field label="예외 처리" value={recordValues(view)['pgm.exception']} />
              <Field label="성능 고려" value={recordValues(view)['pgm.perf']} />
            </dl>
            <dl className="mt-2">
              <div data-design-id="PG-DSN-40-D3:d-path">
                <Field label="구현 위치" value={pathOf(elements, view)} />
              </div>
              {elements && !pathOf(elements, view) ? (
                <p className="py-1 text-sm text-text-muted">
                  구현 위치는 모듈 · 계층을 고르면 패키지 구조 규칙으로 계산해 보입니다
                </p>
              ) : null}
              <div data-design-id="PG-DSN-40-D3:d-test">
                <Field label="시험" value="시험 없음" />
              </div>
            </dl>
          </Card>
        )}
      </div>
    </div>
  );
}

/** 상태 전이 — 왼쪽 목록(살필 것) · 오른쪽 카드(상태 × 사건 표 · 상태 표 · 전이 표) */
function StateMachines({
  projectId,
  checks,
  onlyFlagged = false,
  onChanged,
}: {
  projectId: string;
  checks: ReadonlyMap<string, Check>;
  onlyFlagged?: boolean;
  onChanged: () => void;
}) {
  const [keyword, setKeyword] = useState('');
  const [only, setOnly] = useState(onlyFlagged);
  const writing = useWriting(projectId, '상태 전이', () => {
    onChanged();
    void list.refetch();
    if (picked) void record.refetch();
  });
  const picked = writing.picked;
  const list = useDesignRecords(projectId, { kind: '상태 전이', keyword, page: 1, size: 100 });
  const record = useDesignRecord(picked);
  const tables = useAllRecords(projectId, '테이블', !!picked);
  if (list.isError) return <ErrorState error={list.error} onRetry={() => void list.refetch()} />;
  const flagged = (id: string) => {
    const c = checks.get(id);
    return c ? c.unreachable.length + c.dead_end.length + (c.tested ? 0 : c.transitions) : 0;
  };
  const rows = list.data?.items.filter((r) => !only || flagged(r.id) > 0);
  const view = record.data;
  const states = lines<StateLine>(recordValues(view), 'sts_lines');
  const transitions = lines<TransitionLine>(recordValues(view), 'stt_lines');
  const table = stateEventTable(states, transitions);
  const check = checks.get(picked);
  return (
    <div
      data-screen-id="PG-DSN-40-T2"
      className="grid gap-4 desktop:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]"
    >
      <div className="flex min-w-0 flex-col gap-2">
        <WriteBar
          writing={writing}
          newLabel="상태 전이 만들기"
          newId="PG-DSN-40-T2:b-new"
          trashId="PG-DSN-40-T2:del"
        />
        {writing.trash ? (
          <TrashList
            projectId={projectId}
            kind="상태 전이"
            label="휴지통의 상태 전이"
            canWrite={writing.canWrite}
            page={writing.trashPage}
            size={25}
            onPage={writing.setTrashPage}
            onRestored={writing.restored}
          />
        ) : null}
        <div className="flex flex-wrap items-center gap-3">
          <Find
            designId="PG-DSN-40-T2:kw"
            value={keyword}
            onChange={setKeyword}
            placeholder="번호 · 대상"
          />
          <label className="flex items-center gap-2 text-md">
            <input
              data-design-id="PG-DSN-40-T2:only"
              type="checkbox"
              checked={only}
              onChange={(e) => setOnly(e.target.checked)}
            />
            살필 것만
          </label>
          <span
            data-design-id="PG-DSN-40-T2:n-hit"
            role="status"
            aria-live="polite"
            className="ml-auto text-md text-text-muted"
          >
            {rows ? `${rows.length} / ${list.data?.total ?? 0}` : ''}
          </span>
        </div>
        <div data-design-id="PG-DSN-40-T2:t-st">
          <DataTable<RecordView>
            label="상태 전이 표"
            stack
            columns={[
              {
                key: 'no',
                header: '번호',
                className: 'whitespace-nowrap',
                cell: (r) => <span className="font-mono text-sm">{r.no}</span>,
              },
              {
                key: 'title',
                header: '대상',
                cell: (r) => (
                  <button
                    type="button"
                    onClick={() => writing.pick(r.id)}
                    className="text-left font-semibold text-text-link hover:underline"
                  >
                    {r.title}
                  </button>
                ),
              },
              { key: 'states', header: '상태 수', cell: (r) => checks.get(r.id)?.states ?? 0 },
              {
                key: 'transitions',
                header: '전이 수',
                cell: (r) => checks.get(r.id)?.transitions ?? 0,
              },
              {
                key: 'flag',
                header: '걸린 것',
                cell: (r) => {
                  const n = flagged(r.id);
                  return n ? (
                    <span className="rounded-full bg-tone-warning-bg px-2 font-semibold text-tone-warning-fg">
                      걸림 {n}
                    </span>
                  ) : (
                    '없음'
                  );
                },
              },
            ]}
            rows={rows}
            rowKey={(r) => r.id}
            selectedKey={picked}
            emptyText="맞는 상태 전이가 없습니다"
            emptyDesignId="PG-DSN-40-T2:empty"
          />
        </div>
      </div>
      <div className="min-w-0">
        {writing.editing === 'new' || (writing.editing && view) ? (
          <StateMachinePanel
            key={writing.editing === 'new' ? 'new' : picked}
            projectId={projectId}
            record={writing.editing === 'new' ? undefined : view}
            onClose={writing.cancel}
            onSaved={writing.saved}
            onTrashed={writing.trashed}
          />
        ) : !picked ? (
          <p className="rounded-card border border-dashed border-surface-border px-4 py-10 text-center text-text-muted">
            왼쪽에서 상태 전이를 고릅니다
          </p>
        ) : record.isPending ? (
          <Skeleton className="h-64" />
        ) : record.isError || !view ? (
          <ErrorState error={record.error} onRetry={() => void record.refetch()} />
        ) : (
          <Card
            title={`${view.no} ${view.title ?? ''}`}
            onClose={() => writing.pick('')}
            ids={STATE_CARD}
          >
            {writing.canWrite ? (
              <div className="mb-2">
                <Button
                  data-design-id="PG-DSN-40-D2:b-edit"
                  disabled={record.isFetching}
                  onClick={writing.edit}
                >
                  편집
                </Button>
              </div>
            ) : null}
            <p className="mb-2 text-md">
              <span className="text-text-muted">대상 테이블 </span>
              {orUnset(
                tables.data?.find((row) => row.id === recordValues(view)['stm.table'])?.title,
              )}
            </p>
            <p data-design-id="PG-DSN-40-D2:status" className="mb-2 text-md text-text-muted">
              {view.state} · 버전 {view.version}
            </p>
            <dl
              data-design-id="PG-DSN-40-D2:d-read"
              className="mb-3 grid grid-cols-3 gap-2 text-md"
            >
              <div>
                <dt className="text-text-muted">대상</dt>
                <dd className="font-semibold">{view.title}</dd>
              </div>
              <div>
                <dt className="text-text-muted">상태 수</dt>
                <dd className="font-semibold">{states.length}</dd>
              </div>
              <div>
                <dt className="text-text-muted">전이 수</dt>
                <dd className="font-semibold">{transitions.length}</dd>
              </div>
            </dl>
            <p data-design-id="PG-DSN-40-D2:n-chk" className="mb-3 text-md">
              들어갈 수 없는 상태 {check?.unreachable.length ?? 0}
              {check?.unreachable.length ? ` (${check.unreachable.join(', ')})` : ''} · 끝이 아닌데
              나갈 수 없는 상태 {check?.dead_end.length ?? 0}
              {check?.dead_end.length ? ` (${check.dead_end.join(', ')})` : ''} · 시험 없는 전이{' '}
              {check && !check.tested ? check.transitions : 0}
            </p>
            <h4 className="mb-1 font-bold text-text-strong">상태 × 사건 표</h4>
            {states.length ? (
              <MatrixGrid
                label={`${view.title ?? ''} 상태 × 사건 표`}
                rowHeader="상태"
                rows={table.rows}
                groups={table.groups}
                rowHeaderWidth={180}
                maxHeight="50vh"
                designId="PG-DSN-40-T2:m-se"
                mark={(row, column) => {
                  const m = table.mark(row, column);
                  return {
                    ...m,
                    detail: m.detailText ? (
                      <p className="whitespace-pre-line text-md">{m.detailText}</p>
                    ) : undefined,
                  };
                }}
              />
            ) : (
              <p className="text-text-muted">상태가 적히지 않았습니다</p>
            )}
            <div data-design-id="PG-DSN-40-D2:t-state" className="mt-4">
              <DataTable<StateLine>
                label="상태 표"
                columns={[
                  { key: 'name', header: '상태', cell: (s) => s['sts.name'] },
                  { key: 'start', header: '시작', cell: (s) => (s['sts.start'] ? '예' : '') },
                  { key: 'end', header: '끝', cell: (s) => (s['sts.end'] ? '예' : '') },
                ]}
                rows={states}
                rowKey={(s) => s['sts.name']}
                emptyText="상태가 적히지 않았습니다"
              />
            </div>
            <div data-design-id="PG-DSN-40-D2:t-tr" className="mt-4">
              <DataTable<TransitionLine>
                label="전이 표"
                stack
                columns={[
                  { key: 'from', header: '출발', cell: (t) => t['stt.from'] },
                  {
                    key: 'event',
                    header: '사건',
                    cell: (t) => <span className="break-all">{t['stt.event']}</span>,
                  },
                  {
                    key: 'cond',
                    header: '조건',
                    cell: (t) => orUnset(t['stt.cond']),
                    phone: false,
                  },
                  { key: 'to', header: '도착', cell: (t) => t['stt.to'] },
                  {
                    key: 'perm',
                    header: '필요한 권한',
                    cell: (t) => (
                      <span className="font-mono text-sm">{orUnset(t['stt.perm'])}</span>
                    ),
                  },
                ]}
                rows={transitions}
                rowKey={(t) => (t['stt.no'] ?? '') + t['stt.from'] + t['stt.event'] + t['stt.to']}
                emptyText="전이가 적히지 않았습니다"
              />
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}

/** 고른 시퀀스의 카드 — 그림 · 메시지 표 · 참여자 · 조각 */
function SequenceCard({
  record,
  nameOf,
  kindOf,
  canWrite,
  onEdit,
  onClose,
}: {
  record: RecordView;
  nameOf: (id: string) => string;
  /** 참여자 요소의 종류 */
  kindOf: (id: string) => string;
  canWrite: boolean;
  onEdit: () => void;
  onClose: () => void;
}) {
  const [view, setView] = useState<'picture' | 'table'>(() =>
    // 좁은 화면에서는 같은 내용의 표가 먼저 열린다
    window.matchMedia?.('(max-width: 760px)').matches ? 'table' : 'picture',
  );
  const draft = sequenceDraft(record.title ?? '', recordValues(record));
  const column = new Map(draft.participants.map((p) => [p.key, nameOf(p.el)]));
  return (
    <Card title={`${record.no} ${record.title ?? ''}`} onClose={onClose} ids={SEQUENCE_CARD}>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <span data-design-id="PG-DSN-40-D1:status" className="text-md text-text-muted">
          {record.state} · 버전 {record.version}
        </span>
        <fieldset data-design-id="PG-DSN-40-T1:view" className="flex gap-3 text-md">
          <legend className="sr-only">보기</legend>
          {(['picture', 'table'] as const).map((item) => (
            <label key={item} className="flex items-center gap-1">
              <input type="radio" checked={view === item} onChange={() => setView(item)} />
              {item === 'picture' ? '그림' : '메시지 표'}
            </label>
          ))}
        </fieldset>
        {canWrite ? (
          <Button className="ml-auto" data-design-id="PG-DSN-40-D1:b-edit" onClick={onEdit}>
            편집
          </Button>
        ) : null}
      </div>
      {view === 'picture' ? (
        <SequenceDiagram draft={draft} nameOf={nameOf} />
      ) : (
        <div data-design-id="PG-DSN-40-T1:t-msg">
          <DataTable<Message & { position: number }>
            label="메시지 표"
            stack
            columns={[
              { key: 'no', header: '순서', cell: (m) => m.position },
              { key: 'from', header: '보내는 참여자', cell: (m) => column.get(m.from) },
              { key: 'to', header: '받는 참여자', cell: (m) => column.get(m.to) },
              { key: 'text', header: '내용', cell: (m) => m.text },
              {
                key: 'api',
                header: 'API',
                cell: (m) => (m.api ? nameOf(m.api) : '해당 없음'),
                phone: false,
              },
              { key: 'sync', header: '동기/비동기', cell: (m) => (m.sync ? '동기' : '비동기') },
              { key: 'reply', header: '응답', cell: (m) => (m.reply ? '응답' : '') },
              {
                key: 'frag',
                header: '조각',
                cell: (m) => fragmentsAt(draft.fragments, m.position),
              },
            ]}
            rows={draft.messages.map((m, index) => ({ ...m, position: index + 1 }))}
            rowKey={(m) => m.key}
            emptyText="메시지가 적히지 않았습니다"
          />
        </div>
      )}
      <h4 className="mt-4 mb-1 font-bold text-text-strong">참여자</h4>
      <ol data-design-id="PG-DSN-40-D1:t-part" className="list-decimal pl-5 text-md">
        {draft.participants.map((p) => (
          <li key={p.key}>
            {nameOf(p.el)}
            <span className="text-text-muted"> · {kindOf(p.el)}</span>
          </li>
        ))}
      </ol>
      <h4 className="mt-4 mb-1 font-bold text-text-strong">조각</h4>
      <ul data-design-id="PG-DSN-40-D1:t-frag" className="text-md">
        {draft.fragments.length ? (
          draft.fragments.map((f) => (
            <li key={f.key}>
              {f.kind}
              {f.cond ? ` [${f.cond}]` : ''} — 메시지 {f.first}
              {f.last === f.first ? '' : ` ~ ${f.last}`}
            </li>
          ))
        ) : (
          <li className="text-text-muted">해당 없음</li>
        )}
      </ul>
    </Card>
  );
}

/** 시퀀스 — 왼쪽 목록(쪽 50) · 오른쪽에 고른 시퀀스(처음에는 첫 줄) */
function Sequences({ projectId, onChanged }: { projectId: string; onChanged: () => void }) {
  const [keyword, setKeyword] = useState('');
  const [page, setPage] = useState(1);
  const [closed, setClosed] = useState(false);
  const writing = useWriting(projectId, '시퀀스', () => {
    onChanged();
    void list.refetch();
    if (shown) void record.refetch();
  });
  const list = useDesignRecords(projectId, {
    kind: '시퀀스',
    keyword,
    page,
    size: 50,
    lines: true,
  });
  const shown =
    writing.picked || (writing.editing || closed ? '' : (list.data?.items[0]?.id ?? ''));
  const record = useDesignRecord(shown);
  const elements = useAllRecords(projectId, '아키텍처 요소', !!shown);
  const apis = useAllRecords(projectId, 'API', !!shown);
  if (list.isError) return <ErrorState error={list.error} onRetry={() => void list.refetch()} />;
  const titles = new Map(
    [...(elements.data ?? []), ...(apis.data ?? [])].map((r) => [r.id, r.title ?? r.no]),
  );
  const nameOf = (id: string) => titles.get(id) ?? '…';
  const kinds = new Map(
    (elements.data ?? []).map((r) => [r.id, String(recordValues(r)['ael.kind'] ?? '')]),
  );
  const view = record.data;
  const count = (r: RecordView, array: string) => lines(recordValues(r), array).length;
  return (
    <div
      data-screen-id="PG-DSN-40-T1"
      className="grid gap-4 desktop:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]"
    >
      <div className="flex min-w-0 flex-col gap-2">
        <WriteBar
          writing={writing}
          newLabel="시퀀스 만들기"
          newId="PG-DSN-40-T1:b-new"
          trashId="PG-DSN-40-T1:del"
        />
        {writing.trash ? (
          <TrashList
            projectId={projectId}
            kind="시퀀스"
            label="휴지통의 시퀀스"
            canWrite={writing.canWrite}
            page={writing.trashPage}
            size={25}
            onPage={writing.setTrashPage}
            onRestored={writing.restored}
          />
        ) : null}
        <div className="flex flex-wrap items-center gap-3">
          <Find
            designId="PG-DSN-40-T1:kw"
            value={keyword}
            onChange={(v) => {
              setKeyword(v);
              setPage(1);
            }}
            placeholder="번호 · 이름"
          />
          <span
            data-design-id="PG-DSN-40-T1:n-hit"
            role="status"
            aria-live="polite"
            className="ml-auto text-md text-text-muted"
          >
            {list.data ? `${list.data.total}건` : ''}
          </span>
        </div>
        <div data-design-id="PG-DSN-40-T1:t-seq">
          <DataTable<RecordView>
            label="시퀀스 표"
            stack
            columns={[
              {
                key: 'no',
                header: '번호',
                className: 'whitespace-nowrap',
                cell: (r) => <span className="font-mono text-sm">{r.no}</span>,
              },
              {
                key: 'title',
                header: '이름',
                cell: (r) => (
                  <button
                    type="button"
                    aria-current={r.id === shown ? 'true' : undefined}
                    onClick={() => {
                      setClosed(false);
                      writing.pick(r.id);
                    }}
                    className="text-left font-semibold text-text-link hover:underline"
                  >
                    {r.title}
                  </button>
                ),
              },
              { key: 'parts', header: '참여자 수', cell: (r) => count(r, 'sqp_lines') },
              { key: 'msgs', header: '메시지 수', cell: (r) => count(r, 'sqm_lines') },
              {
                key: 'state',
                header: '상태',
                className: 'whitespace-nowrap',
                cell: (r) => `${r.state} · 버전 ${r.version}`,
              },
            ]}
            rows={list.data?.items}
            rowKey={(r) => r.id}
            emptyText="맞는 시퀀스가 없습니다 — 이 프로젝트에 적힌 시퀀스가 없습니다"
            emptyDesignId="PG-DSN-40-T1:empty"
            paging={
              list.data && list.data.total > 0
                ? { page, size: 50, total: list.data.total, onPage: setPage }
                : undefined
            }
          />
        </div>
      </div>
      <div className="min-w-0">
        {writing.editing === 'new' ? (
          <SequencePanel
            projectId={projectId}
            onClose={writing.cancel}
            onSaved={writing.saved}
            onTrashed={writing.trashed}
          />
        ) : !shown ? (
          <p className="text-text-muted">이름을 누르면 그 시퀀스가 여기에 열립니다</p>
        ) : record.isError ? (
          <ErrorState error={record.error} onRetry={() => void record.refetch()} />
        ) : !view ? (
          <Skeleton className="h-40" />
        ) : writing.editing === 'open' ? (
          <SequencePanel
            key={view.id}
            projectId={projectId}
            record={view}
            onClose={writing.cancel}
            onSaved={writing.saved}
            onTrashed={writing.trashed}
          />
        ) : (
          <SequenceCard
            key={view.id}
            record={view}
            nameOf={nameOf}
            kindOf={(id) => kinds.get(id) ?? ''}
            canWrite={writing.canWrite}
            onEdit={() => {
              // 처음 줄로 열린 카드를 고치면 그 기록을 고른 것으로 둔다
              writing.pick(view.id);
              writing.edit();
            }}
            onClose={() => {
              setClosed(true);
              writing.pick('');
            }}
          />
        )}
      </div>
    </div>
  );
}

/** 모듈 명세 — 왼쪽 모듈 목록(쪽 50) · 오른쪽에 고른 모듈의 명세 카드(처음에는 첫 줄). 고치는 것은 책임 · 명세 글뿐 */
function Modules({ projectId }: { projectId: string }) {
  const [keyword, setKeyword] = useState('');
  const [page, setPage] = useState(1);
  const [closed, setClosed] = useState(false);
  const writing = useWriting(projectId, '아키텍처 요소', () => {
    void elements.refetch();
    if (shown) {
      void spec.refetch();
      void record.refetch();
    }
  });
  const elements = useAllRecords(projectId, '아키텍처 요소');
  const all = moduleRows(elements.data ?? []);
  const found = findModules(all, keyword);
  const rows = found.slice((page - 1) * 50, page * 50);
  const shown = writing.picked || (writing.editing || closed ? '' : (rows[0]?.id ?? ''));
  const spec = useModuleSpec(projectId, shown);
  // 편집 패널의 바탕 — 모듈 요소 기록(다른 칸 · 이름 · 설명을 그대로 두고 저장한다)
  const record = useDesignRecord(shown);
  if (elements.isError)
    return <ErrorState error={elements.error} onRetry={() => void elements.refetch()} />;
  const view = spec.data;
  const open = (id: string) => {
    setClosed(false);
    writing.pick(id);
  };
  return (
    <div
      data-screen-id="PG-DSN-40-D5"
      className="grid gap-4 desktop:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]"
    >
      <div data-design-id="PG-DSN-40:d-mod" className="flex min-w-0 flex-col gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <Find
            value={keyword}
            onChange={(v) => {
              setKeyword(v);
              setPage(1);
            }}
            placeholder="번호 · 이름 · 폴더"
          />
          <span role="status" aria-live="polite" className="ml-auto text-md text-text-muted">
            {elements.data ? `${found.length}건` : ''}
          </span>
        </div>
        <p role="status" className="text-md text-text-muted">
          {writing.notice}
        </p>
        <DataTable<(typeof all)[number]>
          label="모듈 표"
          stack
          columns={[
            {
              key: 'folder',
              header: '패키지 폴더',
              cell: (r) => <span className="font-mono text-sm">{orUnset(r.folder)}</span>,
            },
            {
              key: 'name',
              header: '이름',
              cell: (r) => (
                <button
                  type="button"
                  aria-current={r.id === shown ? 'true' : undefined}
                  onClick={() => open(r.id)}
                  className="text-left font-semibold text-text-link hover:underline"
                >
                  {r.name}
                </button>
              ),
            },
            { key: 'group', header: '묶음', cell: (r) => r.group || '해당 없음' },
          ]}
          rows={elements.data ? rows : undefined}
          rowKey={(r) => r.id}
          selectedKey={shown}
          emptyText={
            keyword.trim()
              ? '맞는 모듈이 없습니다'
              : '적힌 모듈이 없습니다 — 모듈은 아키텍처 설계의 컴포넌트 · 패키지 구조에서 만듭니다'
          }
          paging={
            found.length > 0 ? { page, size: 50, total: found.length, onPage: setPage } : undefined
          }
        />
      </div>
      <div data-design-id="PG-DSN-40:p-mod" className="min-w-0">
        {!shown ? (
          <p className="text-text-muted">이름을 누르면 그 모듈의 명세가 여기에 열립니다</p>
        ) : writing.editing ? (
          record.isError ? (
            <ErrorState error={record.error} onRetry={() => void record.refetch()} />
          ) : !record.data ? (
            <Skeleton className="h-40" />
          ) : (
            <ModuleSpecPanel
              key={record.data.id}
              projectId={projectId}
              record={record.data}
              onClose={writing.cancel}
              onSaved={writing.saved}
            />
          )
        ) : spec.isError ? (
          <ErrorState error={spec.error} onRetry={() => void spec.refetch()} />
        ) : !view ? (
          <Skeleton className="h-64" />
        ) : (
          <Card
            key={view.id}
            title={`${view.no} ${view.name}`}
            onClose={() => {
              setClosed(true);
              writing.pick('');
            }}
            ids={MODULE_CARD}
          >
            <div className="mb-1 flex flex-wrap items-center gap-3">
              <span data-design-id="PG-DSN-40-D5:status" className="text-md text-text-muted">
                {view.state} · 버전 {view.version}
              </span>
              {writing.canWrite ? (
                <Button
                  className="ml-auto"
                  data-design-id="PG-DSN-40-D5:b-edit"
                  disabled={spec.isFetching}
                  onClick={() => {
                    // 처음 줄로 열린 카드를 고치면 그 모듈을 고른 것으로 둔다
                    writing.pick(view.id);
                    writing.edit();
                  }}
                >
                  편집
                </Button>
              ) : null}
            </div>
            <ModuleSpecSections projectId={projectId} spec={view} onOpenModule={open} />
          </Card>
        )}
      </div>
    </div>
  );
}

/** 상세 설계서 — 종이 모양. 개요 · 상태 전이 목록 · 프로그램 목록(쪽 50) · 권한 설계 */
function DocumentView({
  projectId,
  summary,
  base,
}: {
  projectId: string;
  summary: Summary | undefined;
  base: string;
}) {
  const [page, setPage] = useState(1);
  const programs = useDesignRecords(projectId, {
    kind: '프로그램 설계',
    keyword: '',
    page,
    size: 50,
  });
  const machines = useDesignRecords(projectId, {
    kind: '상태 전이',
    keyword: '',
    page: 1,
    size: 100,
  });
  const checks = new Map((summary?.checks ?? []).map((c) => [c.id, c]));
  const { elements } = useElements(projectId);
  const pages = programs.data ? Math.max(1, Math.ceil(programs.data.total / 50)) : 1;
  return (
    <article
      aria-label="상세 설계서"
      className="mx-auto max-w-[60rem] rounded-sm border border-paper-border bg-paper-bg px-8 py-10 text-paper-text shadow-sm print:border-0 print:shadow-none"
    >
      <h2 className="mb-1 text-center text-2xl font-bold">상세 설계서</h2>
      <p className="mb-6 text-center text-sm text-paper-muted">
        프로그램 설계 · 상태 전이 · 시퀀스 · 권한 설계
      </p>
      <h3 className="mt-4 mb-2 text-lg font-bold">1. 개요</h3>
      <table aria-label="1. 개요" className="w-full border-collapse text-md">
        <tbody>
          {[
            ['프로그램 설계', summary?.programs],
            ['구현 위치 없는 프로그램', summary?.programs_without_location],
            ['상태 전이', summary?.state_machines],
            ['상태 · 전이', summary ? `${summary.states} · ${summary.transitions}` : undefined],
            ['시퀀스', summary?.sequences],
            ['권한 설계', summary?.authz_designs],
          ].map(([label, value]) => (
            <tr key={String(label)}>
              <th scope="row" className={PAPER_HEAD + ' w-56'}>
                {label}
              </th>
              <td className={PAPER_CELL}>{value ?? 0}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <h3 className="mt-6 mb-2 text-lg font-bold">2. 상태 전이 목록</h3>
      <table aria-label="2. 상태 전이 목록" className="w-full border-collapse text-md">
        <thead>
          <tr>
            {['번호', '대상', '상태 수', '전이 수', '들어갈 수 없는 상태', '나갈 수 없는 상태'].map(
              (h) => (
                <th key={h} scope="col" className={PAPER_HEAD}>
                  {h}
                </th>
              ),
            )}
          </tr>
        </thead>
        <tbody>
          {(machines.data?.items ?? []).map((r) => {
            const c = checks.get(r.id);
            return (
              <tr key={r.id}>
                <td className={PAPER_CELL + ' font-mono text-sm'}>{r.no}</td>
                <td className={PAPER_CELL}>{r.title}</td>
                <td className={PAPER_CELL}>{c?.states ?? 0}</td>
                <td className={PAPER_CELL}>{c?.transitions ?? 0}</td>
                <td className={PAPER_CELL}>{c?.unreachable.join(', ') || '없음'}</td>
                <td className={PAPER_CELL}>{c?.dead_end.join(', ') || '없음'}</td>
              </tr>
            );
          })}
          {machines.data && !machines.data.items.length ? (
            <tr>
              <td colSpan={6} className={PAPER_CELL}>
                해당 없음 — 적힌 상태 전이 없음
              </td>
            </tr>
          ) : null}
        </tbody>
      </table>
      <h3 className="mt-6 mb-2 text-lg font-bold">3. 프로그램 목록</h3>
      <table aria-label="3. 프로그램 목록" className="w-full border-collapse text-md">
        <thead>
          <tr>
            {['번호', '이름', '맡은 일', '구현 위치', '상태'].map((h) => (
              <th key={h} scope="col" className={PAPER_HEAD}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {(programs.data?.items ?? []).map((r) => (
            <tr key={r.id}>
              <td className={PAPER_CELL + ' font-mono text-sm'}>{r.no}</td>
              <td className={PAPER_CELL + ' break-all'}>{r.title}</td>
              <td className={PAPER_CELL}>{orUnset(r.description)}</td>
              <td className={PAPER_CELL + ' break-all'}>{orUnset(pathOf(elements, r))}</td>
              <td className={PAPER_CELL}>{r.state}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {programs.data && programs.data.total > 50 ? (
        <nav
          aria-label="프로그램 목록의 쪽"
          className="mt-2 flex items-center gap-2 text-md print:hidden"
        >
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage(page - 1)}
            className="rounded-md border border-paper-border px-2 disabled:opacity-50"
          >
            이전 쪽
          </button>
          <span aria-live="polite">
            {page} / {pages}쪽 · {programs.data.total}건
          </span>
          <button
            type="button"
            disabled={page >= pages}
            onClick={() => setPage(page + 1)}
            className="rounded-md border border-paper-border px-2 disabled:opacity-50"
          >
            다음 쪽
          </button>
        </nav>
      ) : null}
      <h3 className="mt-6 mb-2 text-lg font-bold">4. 시퀀스</h3>
      <p>
        {summary?.sequences
          ? `${summary.sequences}건 — 시퀀스 탭에서 봅니다`
          : '해당 없음 — 적힌 시퀀스 없음'}
      </p>
      <h3 className="mt-6 mb-2 text-lg font-bold">5. 권한 설계</h3>
      <p>
        {summary?.authz_designs ? (
          <Link className="text-text-link underline" to={base + '/design/authz-matrix'}>
            권한 매트릭스에서 봅니다(권한 설계 {summary.authz_designs}건)
          </Link>
        ) : (
          '해당 없음 — 적힌 권한 설계 없음'
        )}
      </p>
    </article>
  );
}

/**
 * 상세 설계 — 현황 · 문서 · 모듈 명세 · 프로그램 설계 · 시퀀스 · 상태 전이. 프로그램 설계 · 시퀀스 · 상태 전이는 만들고 고치고, 모듈 명세는 책임 ·
 * 명세 글만 고친다(승인본은 변경 요청으로). 구현 순서 · 규칙 · 결정 카드 · 공백 탭은 그 기록 종류가 생긴 뒤.
 */
export function DetailedDesignPage({ projectId }: { projectId: string }) {
  const navigate = useNavigate();
  const [params, setParams] = useConditionParams();
  const tab: DetailedTab = detailedTab(params.get('tab'));
  const summary = useDetailedSummary(projectId);
  const base = '/projects/' + encodeURIComponent(projectId);
  if (summary.isError && summary.error instanceof HttpError && summary.error.status === 404) {
    return <NotFoundState onHome={() => void navigate('/')} />;
  }
  const s = summary.data;
  const checks = new Map((s?.checks ?? []).map((c) => [c.id, c]));
  const counts: Partial<Record<DetailedTab, number | undefined>> = {
    programs: s?.programs,
    sequences: s?.sequences,
    states: s?.state_machines,
  };
  return (
    <div data-screen-id="PG-DSN-40">
      <header className="mb-3 flex flex-wrap items-baseline gap-x-3">
        <h1 data-design-id="PG-DSN-40:title" className="text-2xl font-bold text-text-strong">
          상세 설계
        </h1>
        <span className="text-md text-text-muted">앱 안쪽을 프로그램 · 상태 수준으로</span>
      </header>
      <nav
        aria-label="상세 설계의 탭"
        data-design-id="PG-DSN-40:tabs"
        className="mb-5 overflow-x-auto border-b border-surface-border"
      >
        <ul className="flex">
          {DETAILED_TABS.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                aria-current={item.id === tab ? 'page' : undefined}
                onClick={() => setParams(item.id === 'overview' ? {} : { tab: item.id })}
                className={cn(
                  'flex items-center gap-2 px-3 py-2 whitespace-nowrap',
                  item.id === tab
                    ? 'border-b-2 border-brand-primary font-semibold text-text-strong'
                    : 'text-text-muted hover:text-text-strong',
                )}
              >
                {item.label}
                {counts[item.id] !== undefined ? (
                  <span className="text-sm text-text-muted">{counts[item.id]}</span>
                ) : null}
              </button>
            </li>
          ))}
        </ul>
      </nav>
      {summary.isError ? (
        <ErrorState
          error={summary.error}
          title="상세 설계를 불러오지 못했습니다"
          onRetry={() => void summary.refetch()}
        />
      ) : tab === 'overview' ? (
        summary.isPending ? (
          <Skeleton className="h-40" />
        ) : (
          <section aria-label="현황" className="flex flex-col gap-4">
            <div className="grid grid-cols-2 gap-2 tablet:grid-cols-3 desktop:grid-cols-5">
              <Tile
                designId="PG-DSN-40:d-sum"
                label="프로그램 설계"
                value={s?.programs}
                to={'?tab=programs'}
              />
              <Tile
                label="구현 위치 없는 프로그램"
                value={s?.programs_without_location}
                to={'?tab=programs'}
              />
              <Tile label="상태 전이" value={s?.state_machines} to={'?tab=states'} />
              <Tile label="시퀀스" value={s?.sequences} to={'?tab=sequences'} />
              <Tile label="권한 설계" value={s?.authz_designs} to={base + '/design/authz-matrix'} />
            </div>
            <h2 className="text-lg font-bold text-text-strong">상태 전이에서 살펴볼 것</h2>
            <div className="grid grid-cols-2 gap-2 tablet:grid-cols-4">
              <Tile label="상태 · 전이" value={(s?.states ?? 0) + (s?.transitions ?? 0)} />
              <Tile
                label="들어갈 수 없는 상태"
                value={s?.unreachable_states}
                to={'?tab=states&only=1'}
              />
              <Tile
                label="끝이 아닌데 나갈 수 없는 상태"
                value={s?.dead_end_states}
                to={'?tab=states&only=1'}
              />
              <Tile
                label="시험 없는 전이"
                value={s?.transitions_without_test}
                to={'?tab=states&only=1'}
              />
            </div>
            <h2 className="text-lg font-bold text-text-strong">프로그램 설계 — 칸마다 채운 수</h2>
            <table
              aria-label="프로그램 설계 — 칸마다 채운 수"
              className="w-full max-w-2xl border-collapse text-md"
            >
              <thead>
                <tr>
                  {['칸', '채운 프로그램', '빈 프로그램', '채움'].map((h) => (
                    <th key={h} scope="col" className={PAPER_HEAD}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {[
                  ...(s?.program_fields ?? []).map((f) => ({ label: f.label, filled: f.filled })),
                  { label: '시험 케이스와 이어짐', filled: s?.programs_tested ?? 0 },
                ].map((f) => {
                  const total = s?.programs ?? 0;
                  return (
                    <tr key={f.label}>
                      <th scope="row" className={PAPER_CELL + ' text-left font-normal'}>
                        <Link to="?tab=programs" className="underline">
                          {f.label}
                        </Link>
                      </th>
                      <td className={PAPER_CELL}>{f.filled}</td>
                      <td className={PAPER_CELL}>{total - f.filled}</td>
                      <td className={PAPER_CELL}>
                        {total ? Math.round((f.filled * 100) / total) + '%' : '해당 없음'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
        )
      ) : tab === 'modules' ? (
        <Modules projectId={projectId} />
      ) : tab === 'programs' ? (
        <Programs projectId={projectId} onChanged={() => void summary.refetch()} />
      ) : tab === 'sequences' ? (
        <Sequences projectId={projectId} onChanged={() => void summary.refetch()} />
      ) : tab === 'states' ? (
        <StateMachines
          projectId={projectId}
          checks={checks}
          onlyFlagged={params.get('only') === '1'}
          onChanged={() => void summary.refetch()}
        />
      ) : (
        <DocumentView projectId={projectId} summary={s} base={base} />
      )}
    </div>
  );
}
