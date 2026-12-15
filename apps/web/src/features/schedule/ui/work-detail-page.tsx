import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';

import { HttpError } from '../../../shared/api/http-error';
import { personLabel, useProjectPeople } from '../../../shared/api/use-project-people';
import {
  APPROVE_ACTION,
  canDoIn,
  useProjectPermissions,
} from '../../../shared/api/use-project-permissions';
import type { RecordRef } from '../../../shared/api/generated/types.gen';
import { useRecord } from '../../../shared/api/use-record';
import { formatDay, formatWhen } from '../../../shared/lib/when';
import { Button } from '../../../shared/ui/base/button';
import { SelectField, TextField } from '../../../shared/ui/base/field';
import { Skeleton } from '../../../shared/ui/base/skeleton';
import { StatusBadge } from '../../../shared/ui/base/status-badge';
import { Tabs } from '../../../shared/ui/base/tabs';
import { DataTable } from '../../../shared/ui/data-grid/data-table';
import { RelationGraph } from '../../../shared/ui/relation-graph';
import { ErrorState, NotFoundState, errorMessage } from '../../../shared/ui/state/state-panel';
import {
  RecordDetailFrame,
  RecordFieldRow,
  RecordSection,
  TrashConfirm,
  restoreRecord,
  trashSummary,
  useTrashRefresh,
  valuesOf,
} from '../../foundation/records';
import { RecordHistoryPanel } from '../../overview';
import {
  approveWork,
  endDependency,
  endRequirementLink,
  linkDependency,
  linkRequirement,
  proposeWorkChange,
  saveAssignment,
  saveWork,
  useAssignment,
  useDependencies,
  useMemberNames,
  useMyMemberId,
  useOpenChanges,
  useRequirementSearch,
  useWorkItems,
  useWorkLinks,
  useWorkRefresh,
  useWorkStatus,
} from '../api/work';
import {
  DEPENDENCY_KINDS,
  PICKED_STATUSES,
  STATUS_CHOOSER_NOTE,
  dayIso,
  draftOf,
  phaseLabel,
  proposalChanges,
  statusTone,
  toFieldValues,
  type WorkDraft,
} from '../model/work';
import { neighborGraph, type NeighborSelf } from '../model/diagram';
import { useSession } from '../../foundation/auth';
import { WorkEditor } from './work-editor';
import { useConditionParams } from '../../../shared/ui/list-conditions/use-condition-params';

type Tab = 'body' | 'trace' | 'order' | 'history';
/** 휴지통에 있는 작업 — 본문과 이력만 본다(연결 · 선후는 살아 있는 작업 사이에서만 센다) */
const TRASHED_TABS = [
  { id: 'body', label: '본문' },
  { id: 'history', label: '이력' },
] as const;
const TABS = [
  { id: 'body', label: '본문' },
  { id: 'trace', label: '추적 링크' },
  { id: 'order', label: '선후 작업' },
  { id: 'history', label: '이력' },
] as const;

/** 선후 작업을 보는 모양 — 같은 의존을 표로(잇고 끊는 곳) · 그래프로(읽기) */
const ORDER_SHAPES = [
  { id: 'table', label: '표' },
  { id: 'graph', label: '그래프' },
] as const;

const APPROVED_NOTE = '승인된 작업은 바로 고치지 못합니다 — 변경 요청으로 바꿉니다';
const workPath = (projectId: string, id: string) => `/projects/${projectId}/work/${id}`;
const day = (value: unknown) => formatDay(dayIso(value)) || '미정';
const reasonOf = (cause: unknown, fallback: string) =>
  (cause instanceof HttpError && (cause.errors[0]?.message || cause.detail)) || fallback;

/** 한 번의 쓰기 — 같은 요청 열쇠로 다시 보내도 한 번만 적용된다. 실패하면 까닭을 돌려준다 */
function useWrite(after: () => Promise<unknown>) {
  const key = useRef<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (write: (requestKey: string) => Promise<void>): Promise<boolean> => {
    if (busy) return false;
    setBusy(true);
    setError(null);
    key.current ??= crypto.randomUUID();
    try {
      await write(key.current);
      key.current = null;
      await after();
      return true;
    } catch (cause) {
      if (cause instanceof HttpError && cause.status !== 0) key.current = null;
      setError((cause instanceof HttpError && cause.errors[0]?.message) || errorMessage(cause));
      if (cause instanceof HttpError && cause.status === 409) await after();
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { run, busy, error };
}

function Failure({ text }: { text: string | null }) {
  return text ? (
    <p role="alert" className="mb-2 text-md text-tone-danger-fg">
      {text}
    </p>
  ) : null;
}

/** 담당 — 구성원 이름으로 보이고, 담당을 정할 수 있는 사람만 바꾼다 */
function Assignee({
  projectId,
  workId,
  canAssign,
}: {
  projectId: string;
  workId: string;
  canAssign: boolean;
}) {
  const assignment = useAssignment(workId);
  const members = useMemberNames(projectId);
  const refresh = useWorkRefresh();
  const write = useWrite(refresh);
  const [editing, setEditing] = useState(false);
  const direct = assignment.data?.direct_assignment;
  const name = direct ? members.get(direct.member_id) || '이름을 읽지 못함' : '담당 없음';
  if (!editing)
    return (
      <span data-design-id="PG-SCH-04:owner" className="inline-flex items-center gap-2">
        담당: {name}
        {canAssign ? (
          <Button data-design-id="PG-SCH-04:b-own" onClick={() => setEditing(true)}>
            담당 지정
          </Button>
        ) : null}
      </span>
    );
  return (
    <span className="inline-flex flex-wrap items-end gap-2">
      <SelectField
        label="담당"
        defaultValue={direct?.member_id ?? ''}
        disabled={write.busy}
        onChange={(event) =>
          void write
            .run((key) =>
              saveAssignment(workId, event.target.value || null, direct?.id ?? null, key),
            )
            .then((ok) => ok && setEditing(false))
        }
      >
        <option value="">담당 없음</option>
        {[...members].map(([id, label]) => (
          <option key={id} value={id}>
            {label}
          </option>
        ))}
      </SelectField>
      <Button onClick={() => setEditing(false)}>닫기</Button>
      <Failure text={write.error} />
    </span>
  );
}

/** 연결된 요구 — 이 작업이 맡은 요구. 잇고 끊는 곳이 여기다 */
function LinkedRequirements({
  projectId,
  workId,
  version,
  canWrite,
  refs,
}: {
  projectId: string;
  workId: string;
  version: number;
  canWrite: boolean;
  /** 작업 줄에 실린 연결된 요구(번호 · 제목 · 이을 때 본 버전) — 줄마다 다시 읽지 않는다 */
  refs: readonly RecordRef[] | undefined;
}) {
  const links = useWorkLinks(workId);
  const refresh = useWorkRefresh();
  const write = useWrite(refresh);
  const [keyword, setKeyword] = useState('');
  const found = useRequirementSearch(projectId, keyword);
  const linked = (links.data?.items ?? []).filter(
    (row) => row.kind === '요구–WBS 연결' && !row.ended_at && row.to_id,
  );
  const linkedIds = new Set(linked.map((row) => row.to_id));
  return (
    <RecordSection title="연결된 요구">
      <Failure text={write.error} />
      <p data-design-id="PG-SCH-04-T2:n-up" className="mb-2 text-md text-text-muted">
        이어진 요구 {linked.length}
      </p>
      {links.isError ? (
        <ErrorState error={links.error} onRetry={() => void links.refetch()} />
      ) : (
        <div data-design-id="PG-SCH-04-T2:t-up" className="mb-3">
          <div data-design-id="PG-SCH-04-T1:t-req">
            <DataTable
              label="연결된 요구 표"
              rows={links.data ? linked : undefined}
              rowKey={(row) => row.id}
              emptyText="미연결 — 이 작업이 맡은 요구가 없습니다. 다음 작업의 차례는 연결된 요구의 중요도로 정해집니다."
              columns={[
                { key: 'kind', header: '종류', className: 'whitespace-nowrap', cell: () => '요구' },
                {
                  key: 'no',
                  header: '번호 · 제목',
                  cell: (row) => {
                    const ref = refs?.find((item) => item.id === row.to_id);
                    return (
                      <Link
                        className="text-text-link"
                        to={`/projects/${projectId}/requirements/${row.to_id}`}
                      >
                        {ref ? `${ref.no} ${ref.title ?? ''}`.trim() : '요구'}
                      </Link>
                    );
                  },
                },
                {
                  key: 'ver',
                  header: '이을 때 본 버전',
                  className: 'whitespace-nowrap',
                  cell: (row) => (row.to_ver ? `버전 ${row.to_ver}` : '—'),
                },
                {
                  key: 'end',
                  header: '끊기',
                  cell: (row) =>
                    canWrite ? (
                      <Button
                        disabled={write.busy}
                        onClick={() =>
                          void write.run((key) => endRequirementLink(row.id, version, key))
                        }
                      >
                        끊기
                      </Button>
                    ) : (
                      '—'
                    ),
                },
              ]}
            />
          </div>
        </div>
      )}
      {canWrite ? (
        <div data-design-id="PG-SCH-04-T2:b-link" className="flex flex-col gap-2">
          <TextField
            label="이을 요구 찾기"
            type="search"
            optional
            value={keyword}
            hint="요구 번호나 제목의 일부"
            onChange={(event) => setKeyword(event.target.value)}
          />
          {keyword.trim() ? (
            <ul className="flex flex-col gap-1 text-md">
              {(found.data?.items ?? [])
                .filter((item) => !linkedIds.has(item.id))
                .slice(0, 10)
                .map((item) => (
                  <li key={item.id} className="flex flex-wrap items-center gap-2">
                    <span>
                      {item.no} {item.title}
                    </span>
                    <Button
                      disabled={write.busy}
                      onClick={() =>
                        void write.run((key) => linkRequirement(workId, item.id, item.version, key))
                      }
                    >
                      잇기
                    </Button>
                  </li>
                ))}
              {found.data && !found.data.items.length ? <li>찾은 요구가 없습니다</li> : null}
            </ul>
          ) : null}
        </div>
      ) : null}
    </RecordSection>
  );
}

/** 선후 작업 — 앞 작업은 여기서 잇고 끊는다. 뒤 작업은 앞 작업 쪽에서 거꾸로 읽은 것이라 여기서 더하지 않는다 */
function Dependencies({
  projectId,
  workId,
  version,
  canWrite,
  approved,
  self,
}: {
  projectId: string;
  workId: string;
  version: number;
  canWrite: boolean;
  approved: boolean;
  /** 그래프의 가운데 상자 — 이 작업의 번호 · 이름 · 상태 */
  self: NeighborSelf;
}) {
  const navigate = useNavigate();
  const [params, setParams] = useConditionParams();
  const shape = params.get('order') === 'graph' ? 'graph' : 'table';
  const setShape = (next: 'table' | 'graph') => {
    const query = new URLSearchParams(params);
    if (next === 'graph') query.set('order', 'graph');
    else query.delete('order');
    setParams(query, { replace: true });
  };
  const dependencies = useDependencies(workId);
  const refresh = useWorkRefresh();
  const write = useWrite(refresh);
  const [adding, setAdding] = useState(false);
  const [keyword, setKeyword] = useState('');
  const [kind, setKind] = useState<(typeof DEPENDENCY_KINDS)[number]>('실행 선행');
  const candidates = useWorkItems(
    projectId,
    { keyword: keyword.trim() || undefined, page: 1, size: 25 },
    adding,
  );
  const rows = dependencies.data?.items ?? [];
  const before = rows.filter((row) => row.after.id === workId);
  const after = rows.filter((row) => row.before.id === workId);
  if (dependencies.isError)
    return <ErrorState error={dependencies.error} onRetry={() => void dependencies.refetch()} />;
  const graph = shape === 'graph' && dependencies.data ? neighborGraph(self, rows) : null;
  return (
    <div data-design-id="PG-SCH-04-T3:view">
      <Tabs
        label="선후 작업을 보는 모양"
        variant="pills"
        items={ORDER_SHAPES}
        value={shape}
        onChange={setShape}
      >
        {shape === 'graph' ? (
          <RecordSection title="의존 그래프 — 이 작업의 앞 작업과 뒤 작업">
            {!graph ? (
              <p className="text-md text-text-subtle">읽는 중입니다</p>
            ) : graph.edges.length ? (
              <>
                <p className="mb-2 text-md text-text-muted">
                  앞 작업 {graph.before} · 뒤 작업 {graph.after} · 선 {graph.edges.length} — 상자를
                  고르면 그 작업으로 갑니다. 잇고 끊는 것은 보는 모양 「표」에서 합니다.
                </p>
                <RelationGraph
                  designId="PG-SCH-04-T3:d-graph"
                  title="의존 그래프"
                  nodes={graph.nodes}
                  edges={graph.edges}
                  layout={graph.layout}
                  selected={workId}
                  onSelect={(id) => {
                    if (id && id !== workId)
                      void navigate(`${workPath(projectId, id)}?tab=order&order=graph`);
                  }}
                />
                <p className="mt-2 text-md text-text-muted">
                  화살표는 앞 작업 → 뒤 작업입니다. 실선은 실행 선행, 점선은 산출물 의존 · 검증
                  의존입니다. 앞 작업의 앞 작업처럼 한 걸음 더 먼 작업은 그 상자를 골라 가서 봅니다.
                </p>
              </>
            ) : (
              <p
                data-design-id="PG-SCH-04-T3:d-graph"
                className="rounded-md border border-surface-border bg-surface-raised p-4 text-md text-text-subtle"
              >
                이 작업에 이어진 앞 작업 · 뒤 작업이 없어 그릴 선이 없습니다
                {canWrite && !approved
                  ? ' — 보는 모양 「표」의 [선행 더하기]로 앞 작업을 잇습니다'
                  : ''}
              </p>
            )}
          </RecordSection>
        ) : (
          <>
            <RecordSection title="앞 작업 — 이 작업이 기다리는 작업">
              <Failure text={write.error} />
              {approved ? <p className="mb-2 text-md text-text-subtle">{APPROVED_NOTE}</p> : null}
              <div data-design-id="PG-SCH-04-T3:t-pre" className="mb-3">
                <DataTable
                  label="앞 작업 표"
                  rows={dependencies.data ? before : undefined}
                  rowKey={(row) => row.id}
                  emptyText="앞 작업이 없습니다"
                  columns={[
                    { key: 'kind', header: '의존 종류', cell: (row) => row.kind },
                    {
                      key: 'before',
                      header: '앞 작업',
                      cell: (row) => (
                        <Link className="text-text-link" to={workPath(projectId, row.before.id)}>
                          {row.before.no} {row.before_name}
                        </Link>
                      ),
                    },
                    {
                      key: 'done',
                      header: '완료 여부',
                      cell: (row) => (
                        <StatusBadge tone={row.before_done ? 'success' : 'neutral'}>
                          {row.before_done ? '완료' : '끝나지 않음'}
                        </StatusBadge>
                      ),
                    },
                    {
                      key: 'end',
                      header: '끊기',
                      cell: (row) =>
                        canWrite && !approved ? (
                          <Button
                            disabled={write.busy}
                            onClick={() =>
                              void write.run((key) => endDependency(row.id, version, key))
                            }
                          >
                            끊기
                          </Button>
                        ) : (
                          '—'
                        ),
                    },
                  ]}
                />
              </div>
              {canWrite && !approved && !adding ? (
                <Button
                  data-design-id="PG-SCH-04-T3:b-add"
                  variant="primary"
                  onClick={() => setAdding(true)}
                >
                  선행 더하기
                </Button>
              ) : null}
              {adding ? (
                <div className="flex flex-col gap-2 rounded-md border border-surface-border p-3">
                  <div className="flex flex-wrap items-end gap-2">
                    <SelectField
                      label="의존 종류"
                      value={kind}
                      onChange={(event) =>
                        setKind(event.target.value as (typeof DEPENDENCY_KINDS)[number])
                      }
                    >
                      {DEPENDENCY_KINDS.map((value) => (
                        <option key={value} value={value}>
                          {value}
                        </option>
                      ))}
                    </SelectField>
                    <TextField
                      label="앞 작업 찾기"
                      type="search"
                      optional
                      value={keyword}
                      onChange={(event) => setKeyword(event.target.value)}
                    />
                    <Button onClick={() => setAdding(false)}>닫기</Button>
                  </div>
                  <ul className="flex flex-col gap-1 text-md">
                    {(candidates.data?.items ?? [])
                      .filter((item) => item.id !== workId)
                      .map((item) => (
                        <li key={item.id} className="flex flex-wrap items-center gap-2">
                          <span>
                            {item.wbs_no} {item.title}
                          </span>
                          <Button
                            disabled={write.busy}
                            onClick={() =>
                              void write
                                .run((key) => linkDependency(workId, item.id, kind, version, key))
                                .then((ok) => ok && setAdding(false))
                            }
                          >
                            앞 작업으로 잇기
                          </Button>
                        </li>
                      ))}
                  </ul>
                </div>
              ) : null}
            </RecordSection>
            <RecordSection title="뒤 작업 — 이 작업을 기다리는 작업">
              <div data-design-id="PG-SCH-04-T3:t-suc">
                <DataTable
                  label="뒤 작업 표"
                  rows={dependencies.data ? after : undefined}
                  rowKey={(row) => row.id}
                  emptyText="뒤 작업이 없습니다 — 뒤 작업은 그 작업의 선후 작업 탭에서 이 작업을 앞 작업으로 이으면 생깁니다"
                  columns={[
                    { key: 'kind', header: '의존 종류', cell: (row) => row.kind },
                    {
                      key: 'after',
                      header: '뒤 작업',
                      cell: (row) => (
                        <Link className="text-text-link" to={workPath(projectId, row.after.id)}>
                          {row.after.no} {row.after_name}
                        </Link>
                      ),
                    },
                    {
                      key: 'status',
                      header: '상태',
                      cell: (row) => (
                        <StatusBadge tone={statusTone(row.after_status)}>
                          {row.after_status}
                        </StatusBadge>
                      ),
                    },
                  ]}
                />
              </div>
            </RecordSection>
          </>
        )}
      </Tabs>
    </div>
  );
}

/** 작업 상세 — 머리(상태 · 기다리는 것 · 담당)와 본문 · 추적 링크 · 선후 작업 · 이력 */
export function WorkDetailPage({ projectId, workId }: { projectId: string; workId: string }) {
  const navigate = useNavigate();
  const [version, setVersion] = useState<number | undefined>(undefined);
  const [tab, setTab] = useState<Tab>('body');
  const [editing, setEditing] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [trashing, setTrashing] = useState(false);
  const [working, setWorking] = useState<'approve' | 'restore' | null>(null);
  const proposeKey = useRef<string | null>(null);
  // 휴지통 보기에서 연 작업 — 살아 있는 작업에만 있는 조회(진행 상태 · 열린 변경 요청)를 부르지 않는다
  const [search] = useSearchParams();
  const fromTrash = search.get('trash') === '1';
  const editBox = useRef<HTMLSpanElement>(null);
  const wasEditing = useRef(false);
  // 고치기 카드를 닫으면(저장 · 취소) 초점을 머리의 [편집]으로 돌린다 — 결과는 상태 알림이 읽는다
  useEffect(() => {
    if (wasEditing.current && !editing) editBox.current?.querySelector('button')?.focus();
    wasEditing.current = editing;
  }, [editing]);
  const record = useRecord({
    path: { record_id: workId },
    query: version ? { version } : undefined,
  });
  const latest = useRecord({ path: { record_id: workId } });
  const trashed = !!latest.data?.trashed_at;
  const approved = !!latest.data && latest.data.approved_version === latest.data.version;
  const status = useWorkStatus(workId, !fromTrash && !trashed);
  const openChanges = useOpenChanges(projectId, workId, approved && !trashed);
  const successors = useDependencies(workId, trashing);
  const trashRefresh = useTrashRefresh(projectId);
  const permissions = useProjectPermissions(projectId);
  const people = useProjectPeople(projectId);
  const refresh = useWorkRefresh();
  const write = useWrite(refresh);
  const session = useSession();
  const myMemberId = useMyMemberId(projectId, session.me?.id);
  const assignment = useAssignment(workId);
  // 계산 값(WBS 번호 · 실제 시작과 끝 · 하위 작업)은 목록 조회가 준다 — 번호로 좁혀 이 작업 한 줄을 읽는다
  const computed = useWorkItems(
    projectId,
    { keyword: latest.data?.no, page: 1, size: 25 },
    !!latest.data?.no,
  );
  const parents = useWorkItems(projectId, { page: 1, size: 100 }, editing);
  const shownParentId = record.data ? valuesOf(record.data)['wbs.parent'] : undefined;
  const parentRecord = useRecord(
    { path: { record_id: typeof shownParentId === 'string' ? shownParentId : '' } },
    { enabled: typeof shownParentId === 'string', retry: false },
  );

  if (record.isError || latest.isError) {
    const error = record.error ?? latest.error;
    if (error instanceof HttpError && error.status === 404)
      return <NotFoundState onHome={() => void navigate(`/projects/${projectId}/work`)} />;
    return (
      <ErrorState
        error={error}
        title="작업을 불러오지 못했습니다"
        onRetry={() => void record.refetch()}
      />
    );
  }
  if (!record.data || !latest.data) return <Skeleton className="h-64 w-full" />;

  const item = computed.data?.items.find((row) => row.id === workId);
  const values = valuesOf(record.data);
  const latestValues = valuesOf(latest.data);
  const atLatest = record.data.version === latest.data.version;
  const everApproved = latest.data.approved_version != null;
  const canWrite = canDoIn(permissions.data, 'P-TASK') && atLatest && !trashed;
  const direct = canWrite && !approved;
  const canPropose =
    canDoIn(permissions.data, 'P-CHANGE-PROPOSE') && atLatest && approved && !trashed;
  const canApprove = canDoIn(permissions.data, APPROVE_ACTION) && atLatest && !approved && !trashed;
  const canTrash = canWrite && !everApproved;
  // 상태는 그 작업의 담당과 프로젝트 관리자(담당을 정할 수 있는 사람)가 고른다
  const assigneeId = assignment.data?.shown_assignee?.member_id;
  const canPickStatus =
    canDoIn(permissions.data, 'P-ASSIGN') || (!!assigneeId && assigneeId === myMemberId);
  const openList = openChanges.data?.items ?? [];
  const waitingHere = (successors.data?.items ?? []).filter(
    (row) => row.before.id === workId,
  ).length;
  const childCount = (item?.children_done ?? 0) + (item?.children_left ?? 0);
  const parentId = typeof values['wbs.parent'] === 'string' ? values['wbs.parent'] : undefined;

  const pick = (picked: string) =>
    void write
      .run((key) => {
        const next = { ...latestValues };
        if (picked) next['wbs.status'] = picked;
        else delete next['wbs.status'];
        return saveWork(workId, latest.data.version, next, key);
      })
      .then((ok) => ok && setNote('상태를 바꿨습니다'));

  const save = async (draft: WorkDraft) => {
    await saveWork(workId, latest.data.version, toFieldValues(draft), crypto.randomUUID());
    setEditing(false);
    setNote('저장했습니다 — 새 버전이 됐습니다');
    await refresh();
  };

  // 승인된 작업 — 승인본과 견주어 바뀐 칸만 변경 요청으로 올리고, 올린 요청으로 간다(승인되기 전에는 작업이 그대로다)
  const propose = async (draft: WorkDraft, reason: string) => {
    const changes = proposalChanges(
      draftOf({ ...latest.data, field_values: latestValues } as never),
      draft,
    );
    if (!changes.length) throw new Error('바뀐 것이 없습니다');
    proposeKey.current ??= crypto.randomUUID();
    try {
      const created = await proposeWorkChange(
        projectId,
        workId,
        latest.data.version,
        changes,
        reason,
        proposeKey.current,
      );
      proposeKey.current = null;
      await refresh();
      void navigate(`/projects/${projectId}/changes/${created}`);
    } catch (cause) {
      if (cause instanceof HttpError && cause.status !== 0) proposeKey.current = null;
      throw cause;
    }
  };

  const open = () => {
    setNote(null);
    setFailure(null);
    setTrashing(false);
    setEditing(true);
  };

  // 승인 — 지금 버전이 승인본이 된다. 그 뒤로는 변경 요청으로만 고친다
  const approve = async () => {
    setWorking('approve');
    setNote(null);
    setFailure(null);
    try {
      await approveWork(projectId, workId, latest.data.version);
      setNote(`승인했습니다 — 버전 ${latest.data.version}이 승인본입니다`);
      await refresh();
    } catch (cause) {
      setFailure(reasonOf(cause, '승인하지 못했습니다'));
    } finally {
      setWorking(null);
    }
  };

  // 복원 — 휴지통에서 꺼낸다(버전은 그대로). 되돌릴 수 있는 일이라 확인을 묻지 않는다
  const restore = async () => {
    setWorking('restore');
    setNote(null);
    setFailure(null);
    try {
      await restoreRecord(workId, latest.data.version);
      await trashRefresh();
      await refresh();
      setNote('복원했습니다');
      void navigate(workPath(projectId, workId), { replace: true });
    } catch (cause) {
      setFailure(reasonOf(cause, '복원하지 못했습니다'));
    } finally {
      setWorking(null);
    }
  };

  return (
    <RecordDetailFrame<Tab>
      screenId="PG-SCH-04"
      back={{
        to: `/projects/${projectId}/work`,
        label: 'WBS · 일정으로',
        designId: 'PG-SCH-04:parent',
      }}
      title={`${item?.wbs_no ? `${item.wbs_no} ` : ''}${record.data.title ?? ''}`}
      titleDesignId="PG-SCH-04:title"
      actions={
        trashed ? (
          canDoIn(permissions.data, 'P-TASK') ? (
            <Button
              data-design-id="PG-SCH-04:b-rest"
              variant="primary"
              busy={working === 'restore'}
              onClick={() => void restore()}
            >
              복원
            </Button>
          ) : null
        ) : editing ? null : (
          <>
            {direct && tab === 'body' ? (
              <span ref={editBox} className="contents">
                <Button data-design-id="PG-SCH-04:b-edit" onClick={open}>
                  편집
                </Button>
              </span>
            ) : null}
            {canPropose && tab === 'body' ? (
              <span ref={editBox} className="contents">
                <Button data-design-id="PG-SCH-04:b-cr" variant="primary" onClick={open}>
                  변경 요청으로 올리기
                </Button>
              </span>
            ) : null}
            {canTrash ? (
              <Button
                data-design-id="PG-SCH-04:b-arch"
                variant="danger"
                disabled={trashing}
                onClick={() => {
                  setNote(null);
                  setFailure(null);
                  setTrashing(true);
                }}
              >
                삭제
              </Button>
            ) : null}
            {canApprove ? (
              <Button
                data-design-id="PG-SCH-04:b-ap"
                busy={working === 'approve'}
                busyLabel="패스키 확인 중…"
                onClick={() => void approve()}
              >
                승인
              </Button>
            ) : null}
          </>
        )
      }
      notices={
        <>
          {note ? (
            <p role="status" className="mb-2 text-md text-tone-success-fg">
              {note}
            </p>
          ) : null}
          <Failure text={write.error} />
          <Failure text={failure} />
          {trashed ? (
            <p
              role="note"
              className="mb-3 rounded-card border border-tone-warning-border bg-tone-warning-bg px-4 py-3 text-md text-tone-warning-fg"
            >
              휴지통에 있는 작업입니다({formatWhen(latest.data.trashed_at)}에 옮김) — 목록 · 다음
              작업 · WBS 번호 · WBS 표에서 빠집니다. [복원]으로 되돌립니다
            </p>
          ) : null}
          {trashing && !trashed ? (
            <div className="mb-3 flex flex-col gap-2">
              {childCount || waitingHere ? (
                <p className="text-md text-text-strong">
                  {childCount
                    ? `하위 작업 ${childCount}건은 함께 옮겨지지 않습니다 — 이 작업이 휴지통에 있는 동안 맨 위 작업으로 보입니다. `
                    : ''}
                  {waitingHere
                    ? `이 작업을 기다리는 뒤 작업 ${waitingHere}건은 기다림이 풀립니다. `
                    : ''}
                </p>
              ) : null}
              <p className="text-md text-text-muted">
                WBS 번호는 남은 작업으로 다시 셉니다 — 뒤 형제의 번호가 당겨지고, 복원하면 제자리로
                돌아옵니다.
              </p>
              <TrashConfirm
                projectId={projectId}
                targets={[
                  {
                    id: workId,
                    no: latest.data.no,
                    title: latest.data.title ?? '',
                    version: latest.data.version,
                  },
                ]}
                onCancel={() => setTrashing(false)}
                onDone={(results) => {
                  setTrashing(false);
                  const summary = trashSummary(results);
                  if (summary.failed) setFailure(summary.failed);
                  else
                    void navigate(`/projects/${projectId}/work`, {
                      state: { note: summary.done },
                    });
                }}
              />
            </div>
          ) : null}
          {openList.length ? (
            <p data-design-id="PG-SCH-04:l-cr" className="mb-3 text-md text-tone-warning-fg">
              열린 변경 요청 {openChanges.data?.total ?? openList.length}건이 승인을 기다립니다 —{' '}
              {openList.map((request, index) => (
                <Link
                  key={request.id}
                  className="mr-2 underline"
                  to={`/projects/${projectId}/changes/${request.id}`}
                >
                  변경 요청 {index + 1} 보기
                </Link>
              ))}
            </p>
          ) : null}
          <div className="mb-3 flex flex-wrap items-center gap-3 text-lg">
            <span data-design-id="PG-SCH-04:status">
              <StatusBadge tone={trashed ? 'neutral' : statusTone(status.data?.status)}>
                {trashed ? '휴지통' : (status.data?.status ?? '읽는 중')}
              </StatusBadge>
            </span>
            {status.data?.waiting ? (
              <span data-design-id="PG-SCH-04:wait">
                기다리는 것({status.data.waiting_kind}): {status.data.waiting}
              </span>
            ) : null}
            {direct ? (
              <SelectField
                data-design-id="PG-SCH-04:st-pick"
                label="상태 고르기"
                value={
                  typeof latestValues['wbs.status'] === 'string' ? latestValues['wbs.status'] : ''
                }
                disabled={write.busy || !canPickStatus}
                title={canPickStatus ? undefined : STATUS_CHOOSER_NOTE}
                onChange={(event) => pick(event.target.value)}
              >
                <option value="">미정 — 계산한 상태만</option>
                {PICKED_STATUSES.map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </SelectField>
            ) : null}
            {trashed ? null : (
              <Assignee
                projectId={projectId}
                workId={workId}
                canAssign={canDoIn(permissions.data, 'P-ASSIGN')}
              />
            )}
          </div>
          <p className="mb-3 text-sm text-text-subtle">
            진행 중 · 완료 · 차단은 사람이 고르고, 다음 예정 · 준비 안 됨 · 승인 필요 · 재확인
            필요는 앞 작업의 상태, 열린 변경 요청, 재확인 대상에서 셈합니다.
            {approved ? ` ${APPROVED_NOTE}.` : ''}
          </p>
          <p
            data-design-id="PG-SCH-04:my"
            className="mb-3 flex flex-wrap gap-x-4 gap-y-1 rounded-md border border-surface-border px-3 py-2 text-sm"
          >
            <b>내 권한</b>
            <span>
              작업 쓰기 — {canDoIn(permissions.data, 'P-TASK') ? '할 수 있음' : '할 수 없음'}
            </span>
            <span>
              담당 지정 — {canDoIn(permissions.data, 'P-ASSIGN') ? '할 수 있음' : '할 수 없음'}
            </span>
            <span>
              칸 바로 고치기 —{' '}
              {direct ? '할 수 있음' : approved ? '승인된 작업이라 변경 요청으로' : '할 수 없음'}
            </span>
            <span>
              상태 고르기 —{' '}
              {!canWrite
                ? '할 수 없음'
                : canPickStatus
                  ? approved
                    ? '변경 요청으로'
                    : '할 수 있음'
                  : '할 수 없음 — 이 작업의 담당과 프로젝트 관리자가 고름'}
            </span>
            {approved ? (
              <span>변경 요청 — {canPropose ? '변경 요청으로 올릴 수 있음' : '올릴 수 없음'}</span>
            ) : null}
            <span>
              삭제 —{' '}
              {canTrash
                ? '할 수 있음(휴지통으로 · 복원할 수 있음)'
                : everApproved
                  ? '승인된 적이 있는 작업은 지우지 못함'
                  : '할 수 없음'}
            </span>
          </p>
        </>
      }
      meta={{
        state: record.data.state,
        version: record.data.version,
        latestVersion: latest.data.version,
        onVersion: setVersion,
        approvedVersion: latest.data.approved_version,
        at: record.data.record_version_at,
      }}
      tabs={{
        label: '작업 상세의 면',
        items: trashed ? TRASHED_TABS : TABS,
        value: trashed && tab !== 'history' ? 'body' : tab,
        onChange: setTab,
        designId: 'PG-SCH-04:tabs',
      }}
    >
      {tab === 'body' || (trashed && tab !== 'history') ? (
        editing && approved ? (
          <WorkEditor
            title="변경 요청으로 올리기"
            initial={draftOf({ ...latest.data, field_values: latestValues } as never)}
            parents={(parents.data?.items ?? [])
              .filter((row) => row.id !== workId && valuesOf(row)['wbs.level'] !== '마일스톤')
              .map((row) => [row.id, `${row.wbs_no} ${row.title ?? ''}`] as const)}
            submitLabel="변경 요청 올리기"
            propose
            canPickStatus={canPickStatus}
            onSave={propose}
            onClose={() => setEditing(false)}
          />
        ) : editing ? (
          <WorkEditor
            title="작업 고치기"
            initial={draftOf({ ...latest.data, field_values: latestValues } as never)}
            parents={(parents.data?.items ?? [])
              .filter((row) => row.id !== workId && valuesOf(row)['wbs.level'] !== '마일스톤')
              .map((row) => [row.id, `${row.wbs_no} ${row.title ?? ''}`] as const)}
            submitLabel="저장"
            onSave={save}
            onClose={() => setEditing(false)}
          />
        ) : (
          <>
            <RecordSection title="작업 묶음 칸">
              {approved ? (
                <p
                  data-design-id="PG-SCH-04-T1:lock"
                  className="mb-2 flex flex-wrap items-center gap-2 text-sm text-text-subtle"
                >
                  {APPROVED_NOTE}
                  {canPropose ? (
                    <Button data-design-id="PG-SCH-04-T1:b-cr-base" onClick={open}>
                      변경 요청으로 올리기
                    </Button>
                  ) : null}
                </p>
              ) : null}
              <dl className="grid gap-x-6 tablet:grid-cols-2 desktop:grid-cols-3">
                <RecordFieldRow
                  label="작업 이름"
                  value={String(values['wbs.name'] ?? record.data.title ?? '')}
                  designId="PG-SCH-04-T1:title"
                />
                <RecordFieldRow
                  label="계층"
                  value={String(values['wbs.level'] ?? '')}
                  designId="PG-SCH-04-T1:level"
                />
                <RecordFieldRow
                  label="상위 작업"
                  value={
                    parentId
                      ? (parentRecord.data?.title ?? '읽는 중입니다')
                      : '해당 없음 — 맨 위 작업'
                  }
                  designId="PG-SCH-04-T1:up"
                />
                <RecordFieldRow
                  label="형제 안 순서"
                  value={String(values['wbs.order'] ?? '')}
                  designId="PG-SCH-04-T1:ord"
                />
                <RecordFieldRow
                  label="마감"
                  value={day(values['wbs.due'])}
                  designId="PG-SCH-04-T1:due"
                />
                <RecordFieldRow
                  label="단계"
                  value={
                    parentId
                      ? `${phaseLabel(item?.phase)} — 맨 위 작업에서 물려받음`
                      : phaseLabel(
                          typeof values['wbs.phase'] === 'string' ? values['wbs.phase'] : undefined,
                        )
                  }
                  designId="PG-SCH-04-T1:phase"
                />
                <RecordFieldRow
                  label="작업 코드"
                  value={typeof values['wbs.code'] === 'string' ? values['wbs.code'] : '없음'}
                />
              </dl>
              <dl>
                <RecordFieldRow
                  label="완료 기준"
                  value={String(values['wbs.done'] ?? '')}
                  designId="PG-SCH-04-T1:done"
                />
              </dl>
            </RecordSection>
            <div className="grid gap-4 desktop:grid-cols-2">
              <RecordSection title="블록 칸">
                <dl className="grid gap-x-6 tablet:grid-cols-2">
                  <RecordFieldRow
                    label="시작 예정"
                    value={day(values['wbs.start_plan'])}
                    designId="PG-SCH-04-T1:start"
                  />
                  <RecordFieldRow
                    label="추정 크기"
                    value={String(values['wbs.size'] ?? '미정')}
                    designId="PG-SCH-04-T1:size"
                  />
                </dl>
              </RecordSection>
              <RecordSection title="계산 칸">
                <p className="mb-2 text-sm text-text-subtle">
                  아래 값은 저장하지 않고 셈합니다 — 실제 시작 · 끝은 상태를 진행 중 · 완료로 고른
                  때(가져올 때 실린 날짜가 있으면 상태를 바꾸기 전까지 그 날짜), 하위 작업은 이
                  작업을 상위로 둔 작업의 상태, 작업 묶음 · 블록은 상위 작업의 계층입니다. 고치려면
                  머리의 상태나 하위 작업의 상태, 상위 작업을 바꿉니다.
                </p>
                <dl className="grid gap-x-6 tablet:grid-cols-2">
                  <RecordFieldRow
                    label="실제 시작"
                    value={formatWhen(item?.actual_start) || '시작 전'}
                    designId="PG-SCH-04-T1:rs"
                  />
                  <RecordFieldRow
                    label="실제 끝"
                    value={formatWhen(item?.actual_end) || '끝나지 않음'}
                    designId="PG-SCH-04-T1:re"
                  />
                  <RecordFieldRow
                    label="마감 지남"
                    value={item?.overdue ? '마감이 지났는데 끝나지 않았습니다' : '아님'}
                    designId="PG-SCH-04-T1:over"
                  />
                  <RecordFieldRow
                    label="하위 작업"
                    value={
                      item && (item.children_done ?? 0) + (item.children_left ?? 0) > 0
                        ? `끝남 ${item.children_done ?? 0} · 남음 ${item.children_left ?? 0}`
                        : '없음'
                    }
                    designId="PG-SCH-04-T1:kids"
                  />
                  <RecordFieldRow
                    label="작업 묶음 · 블록"
                    value={
                      parentId && parentRecord.data
                        ? valuesOf(parentRecord.data)['wbs.level'] === '작업 패키지'
                          ? '블록'
                          : '작업 묶음'
                        : parentId
                          ? '읽는 중입니다'
                          : '작업 묶음'
                    }
                    designId="PG-SCH-04-T1:kind"
                  />
                  <RecordFieldRow
                    label="만든 사람"
                    value={personLabel(people, record.data.acc_id)}
                    designId="PG-SCH-04-T1:by"
                  />
                </dl>
              </RecordSection>
            </div>
          </>
        )
      ) : null}
      {tab === 'trace' ? (
        <LinkedRequirements
          projectId={projectId}
          workId={workId}
          version={latest.data.version}
          canWrite={canWrite}
          refs={item?.linked_requirements}
        />
      ) : null}
      {tab === 'order' ? (
        <Dependencies
          projectId={projectId}
          workId={workId}
          version={latest.data.version}
          canWrite={canWrite}
          approved={approved}
          self={{
            id: workId,
            no: item?.wbs_no ?? latest.data.no,
            title: latest.data.title ?? '',
            status: status.data?.status ?? item?.status ?? '상태를 읽는 중',
          }}
        />
      ) : null}
      {tab === 'history' ? (
        <div data-design-id="PG-SCH-04-T4:t-stem">
          <RecordHistoryPanel
            canWrite={canWrite}
            projectId={projectId}
            key={workId}
            recordId={workId}
            kind="WBS 요소"
          />
        </div>
      ) : null}
    </RecordDetailFrame>
  );
}
