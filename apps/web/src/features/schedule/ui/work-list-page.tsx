import { useRef, useState } from 'react';
import { Link } from 'react-router';

import type { WorkItem } from '../../../shared/api/generated/types.gen';
import { canDoIn, useProjectPermissions } from '../../../shared/api/use-project-permissions';
import { formatDay } from '../../../shared/lib/when';
import { Button, IconButton } from '../../../shared/ui/base/button';
import { Checkbox, SelectField } from '../../../shared/ui/base/field';
import { LinkButton } from '../../../shared/ui/base/link-button';
import { StatusBadge } from '../../../shared/ui/base/status-badge';
import { DataTable, type Column } from '../../../shared/ui/data-grid/data-table';
import { ErrorState } from '../../../shared/ui/state/state-panel';
import { useSession } from '../../foundation/auth';
import { RecordListFrame, valuesOf } from '../../foundation/records';
import {
  createWork,
  useDependencies,
  useMemberNames,
  useMyMemberId,
  useNextWork,
  useWorkItems,
  useWorkRefresh,
  type WorkListQuery,
} from '../api/work';
import {
  EMPTY_DRAFT,
  LEVELS,
  SHOWN_STATUSES,
  dayIso,
  hasChildren,
  statusTone,
  toFieldValues,
  type WorkDraft,
} from '../model/work';
import { WorkEditor } from './work-editor';

const SCREEN = 'PG-SCH-01';
const PAGE_SIZES = [25, 50, 100] as const;
const SORTS = [
  ['wbs_no', 'WBS 번호 순'],
  ['due', '마감 빠른 순'],
  ['start_plan', '시작 예정 빠른 순'],
  ['-updated_at', '최근에 바뀐 순'],
  ['title', '이름 순'],
] as const;

const workPath = (projectId: string, id: string) => `/projects/${projectId}/work/${id}`;

/** 날짜 칸 — 값이 없으면 「미정」 */
function day(value: unknown): string {
  return formatDay(dayIso(value)) || '미정';
}

function useColumns(
  projectId: string,
  members: ReadonlyMap<string, string>,
  expanded: ReadonlySet<string>,
  onToggle: ((id: string) => void) | null,
  chosen: readonly string[],
): Column<WorkItem>[] {
  const columns: Column<WorkItem>[] = [
    {
      key: 'wbs_no',
      header: 'WBS 번호',
      className: 'whitespace-nowrap',
      cell: (row) => (
        <span className="inline-flex items-center gap-1 font-mono">
          {onToggle && hasChildren(row) ? (
            <IconButton
              label={expanded.has(row.id) ? '하위 작업 접기' : '하위 작업 펼치기'}
              aria-expanded={expanded.has(row.id)}
              onClick={(event) => {
                event.stopPropagation();
                onToggle(row.id);
              }}
            >
              <span aria-hidden="true">{expanded.has(row.id) ? '▾' : '▸'}</span>
            </IconButton>
          ) : null}
          {row.wbs_no}
        </span>
      ),
    },
    {
      key: 'name',
      header: '작업 이름',
      cell: (row) => (
        <Link
          className="text-text-link underline-offset-2 hover:underline"
          to={workPath(projectId, row.id)}
          onClick={(event) => event.stopPropagation()}
        >
          {row.title}
        </Link>
      ),
    },
    { key: 'level', header: '계층', cell: (row) => String(valuesOf(row)['wbs.level'] ?? '') },
    {
      key: 'status',
      header: '상태',
      cell: (row) => <StatusBadge tone={statusTone(row.status)}>{row.status}</StatusBadge>,
    },
    {
      key: 'assignee',
      header: '담당',
      cell: (row) =>
        row.assignee ? members.get(row.assignee.member_id) || '이름을 읽지 못함' : '담당 없음',
    },
    {
      key: 'start_plan',
      header: '시작 예정',
      phone: false,
      cell: (row) => day(valuesOf(row)['wbs.start_plan']),
    },
    {
      key: 'due',
      header: '마감',
      cell: (row) => (
        <span className="inline-flex items-center gap-1">
          {day(valuesOf(row)['wbs.due'])}
          {row.overdue ? <StatusBadge tone="danger">마감 지남</StatusBadge> : null}
        </span>
      ),
    },
    {
      key: 'requirements',
      header: '연결된 요구',
      phone: false,
      cell: (row) =>
        row.linked_requirements?.length
          ? row.linked_requirements.map((ref) => ref.no).join(' · ')
          : '미연결',
    },
    {
      key: 'children',
      header: '하위 작업',
      phone: false,
      cell: (row) =>
        hasChildren(row)
          ? `끝남 ${row.children_done ?? 0} · 남음 ${row.children_left ?? 0}`
          : '없음',
    },
  ];
  if (chosen.includes('actual_start'))
    columns.push({
      key: 'actual_start',
      header: '실제 시작',
      cell: (row) => formatDay(row.actual_start) || '시작 전',
    });
  if (chosen.includes('actual_end'))
    columns.push({
      key: 'actual_end',
      header: '실제 끝',
      cell: (row) => formatDay(row.actual_end) || '끝나지 않음',
    });
  if (chosen.includes('size'))
    columns.push({
      key: 'size',
      header: '추정 크기',
      cell: (row) => String(valuesOf(row)['wbs.size'] ?? '미정'),
    });
  return columns;
}

/** 누른 작업의 하위 작업 — 펼친 줄만 그때 읽고, 많으면 그 안에서 쪽을 나눈다 */
function ChildRows({
  projectId,
  parentId,
  members,
  chosen,
  selectedId,
  onSelect,
}: {
  projectId: string;
  parentId: string;
  members: ReadonlyMap<string, string>;
  chosen: readonly string[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  const [page, setPage] = useState(1);
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const children = useWorkItems(projectId, { parent: parentId, page, size: 50 });
  const toggle = (id: string) =>
    setExpanded((before) => {
      const next = new Set(before);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const columns = useColumns(projectId, members, expanded, toggle, chosen);
  if (children.isError)
    return <ErrorState error={children.error} onRetry={() => void children.refetch()} />;
  return (
    <DataTable
      label="하위 작업"
      columns={columns}
      rows={children.data?.items}
      rowKey={(row) => row.id}
      emptyText="하위 작업이 없습니다"
      paging={
        (children.data?.total ?? 0) > 50
          ? { page, size: 50, total: children.data?.total ?? 0, onPage: setPage }
          : undefined
      }
      onRowClick={(row) => onSelect(row.id)}
      selectedKey={selectedId ?? undefined}
      expandedRow={(row) =>
        expanded.has(row.id) ? (
          <ChildRows
            projectId={projectId}
            parentId={row.id}
            members={members}
            chosen={chosen}
            selectedId={selectedId}
            onSelect={onSelect}
          />
        ) : null
      }
      stack
    />
  );
}

/** 옆 — 고른 작업의 선행 · 후행(없으면 다음 작업) */
function SelectedWork({
  projectId,
  workId,
  onClose,
}: {
  projectId: string;
  workId: string;
  onClose: () => void;
}) {
  const dependencies = useDependencies(workId);
  const rows = dependencies.data?.items ?? [];
  const before = rows.filter((row) => row.after.id === workId);
  const after = rows.filter((row) => row.before.id === workId);
  const waiting = before.filter((row) => !row.before_done).length;
  return (
    <aside
      aria-label="고른 작업"
      className="flex w-full flex-col gap-3 rounded-md border border-surface-border bg-surface-raised p-4"
    >
      <h2 className="text-xl font-semibold text-text-strong">고른 작업</h2>
      {waiting ? (
        <p data-design-id="PG-SCH-01:s-block" className="text-md text-status-warning">
          끝나지 않은 선행 {waiting}건
        </p>
      ) : null}
      <section data-design-id="PG-SCH-01:s-pre" aria-label="선행">
        <h3 className="text-md font-semibold text-text-strong">선행 — 이것이 끝나야 시작</h3>
        {before.length ? (
          <ul className="flex flex-col gap-1 text-md">
            {before.map((row) => (
              <li key={row.id}>
                <Link className="text-text-link" to={workPath(projectId, row.before.id)}>
                  {row.before.no} {row.before_name}
                </Link>{' '}
                · {row.before_done ? '완료' : '끝나지 않음'}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-md text-text-subtle">선행이 없습니다</p>
        )}
      </section>
      <section data-design-id="PG-SCH-01:s-suc" aria-label="후행">
        <h3 className="text-md font-semibold text-text-strong">후행 — 이것이 끝나야 풀림</h3>
        {after.length ? (
          <ul className="flex flex-col gap-1 text-md">
            {after.map((row) => (
              <li key={row.id}>
                <Link className="text-text-link" to={workPath(projectId, row.after.id)}>
                  {row.after.no} {row.after_name}
                </Link>{' '}
                · {row.after_status}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-md text-text-subtle">후행이 없습니다</p>
        )}
      </section>
      <div className="flex gap-2">
        <LinkButton data-design-id="PG-SCH-01:s-more" to={workPath(projectId, workId)}>
          자세히 보기
        </LinkButton>
        <Button data-design-id="PG-SCH-01:s-close" onClick={onClose}>
          닫기
        </Button>
      </div>
    </aside>
  );
}

function NextWork({ projectId }: { projectId: string }) {
  const next = useNextWork(projectId);
  return (
    <aside
      aria-label="다음 작업"
      data-design-id="PG-SCH-01:t-next"
      className="flex w-full flex-col gap-2 rounded-md border border-surface-border bg-surface-raised p-4"
    >
      <h2 className="text-xl font-semibold text-text-strong">다음 작업</h2>
      <p className="text-sm text-text-subtle">
        앞 작업이 모두 끝났고 차단이 아닌 작업을, 연결된 요구의 우선순위 순으로 셈합니다. 차례를
        바꾸려면 앞 작업의 상태나 요구의 우선순위를 고칩니다.
      </p>
      {next.isError ? (
        <ErrorState error={next.error} onRetry={() => void next.refetch()} />
      ) : next.data?.items.length ? (
        <ol className="flex flex-col gap-1 text-md">
          {next.data.items.map((item) => (
            <li key={item.id} className="flex items-center justify-between gap-2">
              <Link className="text-text-link" to={workPath(projectId, item.id)}>
                {item.name}
              </Link>
              <span className="whitespace-nowrap text-text-subtle">
                {item.moscow ?? '연결된 요구 없음'}
              </span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-md text-text-subtle">
          {next.data ? '지금 시작할 수 있는 작업이 없습니다' : '읽는 중입니다'}
        </p>
      )}
      {(next.data?.total ?? 0) > (next.data?.items.length ?? 0) ? (
        <p className="text-sm text-text-subtle">
          모두 {next.data?.total}건 가운데 앞의 {next.data?.items.length}건
        </p>
      ) : null}
    </aside>
  );
}

/** WBS · 일정 — 작업을 계층대로 보고, 더하고, 다음에 할 일을 본다 */
export function WorkListPage({ projectId }: { projectId: string }) {
  const [keyword, setKeyword] = useState('');
  const [moreOpen, setMoreOpen] = useState(false);
  const [status, setStatus] = useState('');
  const [level, setLevel] = useState('');
  const [overdue, setOverdue] = useState(false);
  const [mine, setMine] = useState(false);
  const [page, setPage] = useState(1);
  const [size, setSize] = useState<number>(50);
  const [sort, setSort] = useState('wbs_no');
  const [chosen, setChosen] = useState<readonly string[]>([]);
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [parentKeyword, setParentKeyword] = useState('');
  const [note, setNote] = useState<string | null>(null);
  const requestKey = useRef<string | null>(null);

  const permissions = useProjectPermissions(projectId);
  const canWrite = canDoIn(permissions.data, 'P-TASK');
  const members = useMemberNames(projectId);
  const session = useSession();
  const myMemberId = useMyMemberId(projectId, session.me?.id);
  const refresh = useWorkRefresh();

  // 조건을 걸거나 차례를 바꾸면 계층을 접지 않고 맞는 작업을 한 줄씩 보인다. 아니면 맨 위 작업만 읽고 누른 줄만 펼친다
  const filterCount = Number(!!status) + Number(!!level) + Number(overdue) + Number(!!mine);
  const flat = !!keyword.trim() || filterCount > 0 || sort !== 'wbs_no';
  const query: WorkListQuery = {
    keyword: keyword.trim() || undefined,
    parent: flat ? undefined : 'none',
    status: status || undefined,
    level: level || undefined,
    overdue,
    assigneeId: mine && myMemberId ? myMemberId : undefined,
    sort: sort === 'wbs_no' ? undefined : sort,
    page,
    size,
  };
  const list = useWorkItems(projectId, query);
  const parents = useWorkItems(
    projectId,
    { keyword: parentKeyword.trim() || undefined, page: 1, size: 100 },
    creating,
  );
  const toggle = (id: string) =>
    setExpanded((before) => {
      const next = new Set(before);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const columns = useColumns(projectId, members, expanded, flat ? null : toggle, chosen);
  const firstPage = <T,>(set: (value: T) => void) => {
    return (value: T) => {
      set(value);
      setPage(1);
    };
  };

  const save = async (draft: WorkDraft) => {
    requestKey.current ??= crypto.randomUUID();
    await createWork(projectId, toFieldValues(draft), requestKey.current);
    requestKey.current = null;
    setCreating(false);
    setNote('작업을 만들었습니다');
    if (draft.parentId) setExpanded((before) => new Set(before).add(draft.parentId));
    await refresh();
  };

  return (
    <RecordListFrame<WorkItem>
      screenId={SCREEN}
      title={`WBS · 일정${list.data ? ` — 작업 ${list.data.total}` : ''}`}
      titleDesignId="PG-SCH-01:title"
      headActions={
        <>
          <LinkButton data-design-id="PG-SCH-01:l-doc" to={`/projects/${projectId}/documents/wbs`}>
            문서로 보기
          </LinkButton>
          {canWrite ? (
            <Button
              data-design-id="PG-SCH-01:b-new"
              variant="primary"
              onClick={() => {
                setNote(null);
                setCreating(true);
              }}
            >
              작업 더하기
            </Button>
          ) : null}
        </>
      }
      search={{
        label: '작업 찾기',
        keyword,
        onKeyword: firstPage(setKeyword),
        keywordDesignId: 'PG-SCH-01:kw',
        moreOpen,
        onMore: () => setMoreOpen((open) => !open),
        filterCount,
        onClear: () => {
          setKeyword('');
          setStatus('');
          setLevel('');
          setOverdue(false);
          setMine(false);
          setPage(1);
        },
      }}
      toolbarStart={
        <>
          <Checkbox
            data-design-id="PG-SCH-01:mine"
            label="내 담당"
            disabled={!myMemberId}
            checked={mine}
            onChange={() => firstPage(setMine)(!mine)}
          />
          <Checkbox
            data-design-id="PG-SCH-01:late"
            label="마감 지난 것만"
            checked={overdue}
            onChange={() => firstPage(setOverdue)(!overdue)}
          />
        </>
      }
      conditions={
        <>
          <SelectField
            label="상태"
            value={status}
            onChange={(event) => firstPage(setStatus)(event.target.value)}
          >
            <option value="">모든 상태</option>
            {SHOWN_STATUSES.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </SelectField>
          <SelectField
            label="계층"
            value={level}
            onChange={(event) => firstPage(setLevel)(event.target.value)}
          >
            <option value="">모든 계층</option>
            {LEVELS.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </SelectField>
        </>
      }
      pageSize={{
        value: size,
        options: PAGE_SIZES,
        onChange: (value) => firstPage(setSize)(Number(value)),
      }}
      sort={{ value: sort, options: SORTS, onChange: firstPage(setSort) }}
      optional={{
        columns: [
          { key: 'actual_start', header: '실제 시작', cell: () => null },
          { key: 'actual_end', header: '실제 끝', cell: () => null },
          { key: 'size', header: '추정 크기', cell: () => null },
        ],
        chosen,
        onToggle: (key) =>
          setChosen((before) =>
            before.includes(key) ? before.filter((item) => item !== key) : [...before, key],
          ),
      }}
      bands={
        <>
          {note ? (
            <p role="status" className="mb-3 text-md text-status-success">
              {note}
            </p>
          ) : null}
          {creating ? (
            <WorkEditor
              title="새 작업"
              initial={{ ...EMPTY_DRAFT, parentId: selectedId ?? '' }}
              parents={(parents.data?.items ?? [])
                .filter((item) => valuesOf(item)['wbs.level'] !== '마일스톤')
                .map((item) => [item.id, `${item.wbs_no} ${item.title ?? ''}`] as const)}
              parentsMore={(parents.data?.total ?? 0) > 100 || !!parentKeyword}
              onParentSearch={setParentKeyword}
              submitLabel="저장"
              onSave={save}
              onClose={() => setCreating(false)}
              designIds={{
                name: 'PG-SCH-01:c-name',
                level: 'PG-SCH-01:c-level',
                up: 'PG-SCH-01:c-up',
                done: 'PG-SCH-01:c-done',
                due: 'PG-SCH-01:c-due',
                save: 'PG-SCH-01:c-save',
                cancel: 'PG-SCH-01:c-cancel',
              }}
            />
          ) : null}
        </>
      }
      body={
        list.isError ? (
          <ErrorState
            error={list.error}
            title="일정을 불러오지 못했습니다"
            onRetry={() => void list.refetch()}
          />
        ) : undefined
      }
      table={{
        designId: 'PG-SCH-01:t-wbs',
        label: '작업 표',
        columns,
        rows: list.data?.items,
        rowKey: (row) => row.id,
        emptyText:
          flat || !canWrite
            ? '조건에 맞는 작업이 없습니다'
            : '작업이 아직 없습니다 — [작업 더하기]로 첫 작업을 만듭니다',
        paging: {
          page,
          size,
          total: list.data?.total ?? 0,
          showRange: true,
          onPage: setPage,
        },
        onRowClick: (row) => setSelectedId((before) => (before === row.id ? null : row.id)),
        selectedKey: selectedId ?? undefined,
        expandedRow: (row) =>
          !flat && expanded.has(row.id) ? (
            <ChildRows
              projectId={projectId}
              parentId={row.id}
              members={members}
              chosen={chosen}
              selectedId={selectedId}
              onSelect={(id) => setSelectedId((before) => (before === id ? null : id))}
            />
          ) : null,
        stack: true,
      }}
      side={
        selectedId ? (
          <SelectedWork
            key={selectedId}
            projectId={projectId}
            workId={selectedId}
            onClose={() => setSelectedId(null)}
          />
        ) : (
          <NextWork projectId={projectId} />
        )
      }
    />
  );
}
