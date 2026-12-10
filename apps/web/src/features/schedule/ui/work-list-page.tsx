import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';

import type { WorkItem } from '../../../shared/api/generated/types.gen';
import { canDoIn, useProjectPermissions } from '../../../shared/api/use-project-permissions';
import { MEDIA, useMediaQuery } from '../../../shared/hooks/use-media-query';
import { formatDay } from '../../../shared/lib/when';
import { Button, IconButton } from '../../../shared/ui/base/button';
import { Checkbox, SelectField } from '../../../shared/ui/base/field';
import { ListConditionBar } from '../../../shared/ui/list-conditions/list-condition-bar';
import { LinkButton } from '../../../shared/ui/base/link-button';
import { StatusBadge } from '../../../shared/ui/base/status-badge';
import { Tabs } from '../../../shared/ui/base/tabs';
import { DataTable, type Column } from '../../../shared/ui/data-grid/data-table';
import { ErrorState } from '../../../shared/ui/state/state-panel';
import { useSession } from '../../foundation/auth';
import { TrashList, valuesOf } from '../../foundation/records';
import {
  createWork,
  useDependencies,
  useMemberNames,
  useMyMemberId,
  useNextWork,
  useWorkChildren,
  useWorkItems,
  useWorkRefresh,
  type WorkListQuery,
} from '../api/work';
import {
  EMPTY_DRAFT,
  LEVELS,
  SHOWN_STATUSES,
  WORK_KIND,
  dayIso,
  hasChildren,
  statusTone,
  toFieldValues,
  type WorkDraft,
} from '../model/work';
import { WorkDiagram } from './work-diagram';
import { WorkEditor } from './work-editor';
import { WorkRaci } from './work-raci';

const SCREEN = 'PG-SCH-01';
const PAGE_SIZES = [25, 50, 100] as const;
const SORTS = [
  ['wbs_no', 'WBS 번호 순'],
  ['due', '마감 빠른 순'],
  ['start_plan', '시작 예정 빠른 순'],
  ['-updated_at', '최근에 바뀐 순'],
  ['title', '이름 순'],
] as const;

/**
 * 보기 — 같은 작업을 간트 · 네트워크 · 표 · 책임 배정으로 본다. 고른 보기는 주소의 view 값에 남는다.
 * 값이 없으면 넓은 폭은 간트, 휴대폰 폭은 표로 연다
 */
const VIEWS = [
  { id: 'gantt', label: '간트' },
  { id: 'net', label: '네트워크' },
  { id: 'table', label: '표' },
  { id: 'raci', label: '책임 배정' },
] as const;
type View = (typeof VIEWS)[number]['id'];

const workPath = (projectId: string, id: string) => `/projects/${projectId}/work/${id}`;

/** 날짜 칸 — 값이 없으면 「미정」 */
function day(value: unknown): string {
  return formatDay(dayIso(value)) || '미정';
}

const NOWRAP = 'whitespace-nowrap';

function useColumns(
  projectId: string,
  members: ReadonlyMap<string, string>,
  expanded: ReadonlySet<string>,
  onToggle: ((id: string) => void) | null,
  chosen: readonly string[],
): Column<Line>[] {
  const columns: Column<Line>[] = [
    {
      key: 'wbs_no',
      header: 'WBS 번호',
      className: NOWRAP,
      cell: (row) => (
        <span
          className={
            'inline-flex items-center gap-1 font-mono ' + (INDENT[Math.min(row.depth, 4)] ?? '')
          }
        >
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
      className: 'min-w-48',
      cell: (row) => (
        <span className={row.depth === 0 && hasChildren(row) ? 'font-semibold' : undefined}>
          <Link
            className="text-text-link underline-offset-2 hover:underline"
            to={workPath(projectId, row.id)}
            onClick={(event) => event.stopPropagation()}
          >
            {row.title}
          </Link>
          {row.depth === 0 && hasChildren(row) ? (
            <span className="text-text-muted">
              {' '}
              · {(row.children_done ?? 0) + (row.children_left ?? 0)}
            </span>
          ) : null}
        </span>
      ),
    },
    {
      key: 'level',
      header: '계층',
      className: NOWRAP,
      cell: (row) => String(valuesOf(row)['wbs.level'] ?? ''),
    },
    {
      key: 'status',
      header: '상태',
      className: NOWRAP,
      cell: (row) => <StatusBadge tone={statusTone(row.status)}>{row.status}</StatusBadge>,
    },
    {
      key: 'assignee',
      header: '담당',
      className: NOWRAP,
      cell: (row) =>
        row.assignee ? members.get(row.assignee.member_id) || '이름을 읽지 못함' : '담당 없음',
    },
    {
      key: 'start_plan',
      header: '시작 예정',
      phone: false,
      className: NOWRAP,
      cell: (row) => day(valuesOf(row)['wbs.start_plan']),
    },
    {
      key: 'due',
      header: '마감',
      className: NOWRAP,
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
      className: NOWRAP,
      cell: (row) =>
        hasChildren(row)
          ? `끝남 ${row.children_done ?? 0} · 남음 ${row.children_left ?? 0}`
          : '없음',
    },
    {
      key: 'predecessors',
      header: '선행',
      phone: false,
      className: NOWRAP,
      cell: (row) =>
        row.predecessors?.length ? row.predecessors.map((item) => item.wbs_no).join(' ') : '—',
    },
  ];
  if (chosen.includes('actual_start'))
    columns.push({
      key: 'actual_start',
      header: '실제 시작',
      className: NOWRAP,
      cell: (row) => formatDay(row.actual_start) || '시작 전',
    });
  if (chosen.includes('actual_end'))
    columns.push({
      key: 'actual_end',
      header: '실제 끝',
      className: NOWRAP,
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

/** 표의 한 줄 — 펼친 상위 작업 아래에 하위 작업이 같은 열로 이어진다(깊이만큼 들여씀) */
type Line = WorkItem & { depth: number };

const INDENT = ['', 'pl-5', 'pl-10', 'pl-14', 'pl-18'] as const;

/** WBS · 일정 — 작업을 계층대로 보고, 더하고, 다음에 할 일을 본다 */
export function WorkListPage({ projectId }: { projectId: string }) {
  const [keyword, setKeyword] = useState('');
  // 대시보드의 막대에서 오면 주소의 status 값으로 그 상태만 거른 채 열린다(목록에 없는 값은 무시)
  const [search, setSearch] = useSearchParams();
  const askedStatus = search.get('status') ?? '';
  const [status, setStatus] = useState<string>(
    (SHOWN_STATUSES as readonly string[]).includes(askedStatus) ? askedStatus : '',
  );
  const [level, setLevel] = useState('');
  const [overdue, setOverdue] = useState(false);
  const [mine, setMine] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [size, setSize] = useState<number>(50);
  const [sort, setSort] = useState('wbs_no');
  const [chosen, setChosen] = useState<readonly string[]>([]);
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [creatingHere, setCreatingHere] = useState(false);
  const [parentKeyword, setParentKeyword] = useState('');
  // 작업 상세에서 지우고 돌아오면 그 결과를 한 번 알린다
  const arrived = (useLocation().state as { note?: string } | null)?.note ?? null;
  const [note, setNote] = useState<string | null>(arrived);
  // 휴지통 보기 — 주소에 남아 새로 고침 · 뒤로 가기에 그대로다
  const trash = search.get('trash') === '1';
  const [trashPage, setTrashPage] = useState(1);
  const showTrash = (on: boolean) => {
    const next = new URLSearchParams(search);
    if (on) next.set('trash', '1');
    else next.delete('trash');
    setNote(null);
    setTrashPage(1);
    setSearch(next);
  };
  const wide = useMediaQuery(MEDIA.tablet);
  const askedView = search.get('view');
  const view: View = VIEWS.find((item) => item.id === askedView)?.id ?? (wide ? 'gantt' : 'table');
  const drawing = (view === 'gantt' || view === 'net') && !trash;
  // 보기를 바꿔도 고른 작업은 남는다
  const setView = (next: View) => {
    const params = new URLSearchParams(search);
    params.set('view', next);
    setSearch(params);
  };
  const permissions = useProjectPermissions(projectId);
  const canWrite = canDoIn(permissions.data, 'P-TASK');
  // 상단 바의 [만들기]로 오면 주소의 panel 값이 새 작업 카드를 연다 — 닫으면 주소에서 지운다
  const askedNew = search.get('panel') === 'new-work';
  const creating = creatingHere || (askedNew && canWrite);
  const setCreating = (on: boolean) => {
    setCreatingHere(on);
    if (on || !askedNew) return;
    const next = new URLSearchParams(search);
    next.delete('panel');
    setSearch(next, { replace: true });
  };
  const requestKey = useRef<string | null>(null);
  const newButtonBox = useRef<HTMLSpanElement>(null);
  const wasCreating = useRef(false);

  // 새 작업 카드를 닫으면(저장 · 취소) 초점을 [작업 더하기]로 돌린다 — 결과는 상태 알림이 읽는다
  useEffect(() => {
    if (wasCreating.current && !creating) newButtonBox.current?.querySelector('button')?.focus();
    wasCreating.current = creating;
  }, [creating]);

  const members = useMemberNames(projectId);
  const session = useSession();
  const myMemberId = useMyMemberId(projectId, session.me?.id);
  const refresh = useWorkRefresh();

  // 조건을 걸거나 차례를 바꾸면 계층을 접지 않고 맞는 작업을 한 줄씩 보인다. 아니면 맨 위 작업만 읽고 누른 줄만 펼친다
  const filterCount = Number(!!status) + Number(!!level) + Number(overdue) + Number(mine);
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
  const list = useWorkItems(projectId, query, !trash && view === 'table');
  // 전체 작업 수 — 거르기 없이 건수만 본다(쪽 크기와 무관하게 한 번)
  const everything = useWorkItems(projectId, { page: 1, size: 25 });
  const openIds = flat ? [] : [...expanded];
  const children = useWorkChildren(projectId, openIds);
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

  const lines: Line[] = [];
  const place = (rows: readonly WorkItem[], depth: number) => {
    for (const row of rows) {
      lines.push({ ...row, depth });
      const opened = children.get(row.id);
      if (!flat && expanded.has(row.id) && opened) place(opened.items, depth + 1);
    }
  };
  if (list.data) place(list.data.items, 0);
  const cut = openIds.filter((id) => {
    const opened = children.get(id);
    return opened && opened.total > opened.items.length;
  }).length;

  const save = async (draft: WorkDraft) => {
    requestKey.current ??= crypto.randomUUID();
    await createWork(projectId, toFieldValues(draft), requestKey.current);
    requestKey.current = null;
    setCreating(false);
    setNote('작업을 만들었습니다');
    if (draft.parentId) setExpanded((before) => new Set(before).add(draft.parentId));
    await refresh();
  };

  // 빈 글 — 조건을 걸었으면 조건 이야기, 아니면 첫 작업을 만드는 길
  const emptyText = (narrowed: boolean) =>
    narrowed || !canWrite
      ? '조건에 맞는 작업이 없습니다'
      : '작업이 아직 없습니다 — [작업 더하기]로 첫 작업을 만듭니다';

  const optional = [
    { key: 'actual_start', header: '실제 시작' },
    { key: 'actual_end', header: '실제 끝' },
    { key: 'size', header: '추정 크기' },
  ] as const;

  return (
    <div data-screen-id={SCREEN}>
      <header className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2">
        <h1 data-design-id="PG-SCH-01:title" className="text-2xl font-bold text-text-strong">
          WBS · 일정
        </h1>
        <span className="rounded-md bg-surface-sunken px-2 py-0.5 text-md text-text-muted">
          작업 {everything.data?.total ?? '…'}
        </span>
        {note ? (
          <span role="status" className="text-md text-status-success">
            {note}
          </span>
        ) : null}
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {view !== 'table' ? null : (
            <span className="text-md text-text-muted" title="표에 보이는 줄 / 프로젝트의 모든 작업">
              {lines.length} / {everything.data?.total ?? '…'}
            </span>
          )}
          <LinkButton data-design-id="PG-SCH-01:l-doc" to={`/projects/${projectId}/documents/wbs`}>
            문서로 보기
          </LinkButton>
          {canWrite ? (
            <span ref={newButtonBox} className="contents">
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
            </span>
          ) : null}
        </div>
      </header>
      <ListConditionBar
        label="작업 찾기"
        keyword={{
          value: keyword,
          onChange: (value) => firstPage(setKeyword)(value),
          designId: 'PG-SCH-01:kw',
        }}
        filterCount={filterCount}
        open={moreOpen}
        onToggle={() => setMoreOpen((before) => !before)}
        onClear={() => {
          setKeyword('');
          setStatus('');
          setLevel('');
          setOverdue(false);
          setMine(false);
          setPage(1);
        }}
        filters={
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
            <Checkbox
              data-design-id="PG-SCH-01:mine"
              label="내 담당"
              hint={drawing ? '그림에서는 거르지 않고 내 작업을 도드라지게 합니다' : undefined}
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
        tools={
          <>
            {view !== 'table' ? null : (
              <SelectField
                label="정렬"
                value={sort}
                onChange={(e) => firstPage(setSort)(e.target.value)}
              >
                {SORTS.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </SelectField>
            )}
            <Checkbox
              data-design-id="PG-SCH-01:trash"
              label="휴지통"
              hint="켜면 삭제한 작업만 보입니다"
              checked={trash}
              onChange={(event) => showTrash(event.target.checked)}
            />
            <details className={view !== 'table' ? 'hidden' : 'relative'}>
              <summary className="cursor-pointer text-md text-text-link">열 고르기</summary>
              <div className="absolute right-0 z-dropdown mt-1 grid w-max max-w-80 gap-2 rounded-md border border-surface-border bg-surface-popover p-3 shadow-md">
                {optional.map((col) => (
                  <Checkbox
                    key={col.key}
                    label={col.header}
                    checked={chosen.includes(col.key)}
                    onChange={() =>
                      setChosen((before) =>
                        before.includes(col.key)
                          ? before.filter((item) => item !== col.key)
                          : [...before, col.key],
                      )
                    }
                  />
                ))}
              </div>
            </details>
          </>
        }
      />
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
      <div className="grid items-start gap-4 desktop:grid-cols-[minmax(0,1fr)_17rem]">
        <div className="min-w-0" data-design-id="PG-SCH-01:view">
          {trash ? (
            <TrashList
              projectId={projectId}
              kind={WORK_KIND}
              label="휴지통의 작업"
              designId="PG-SCH-01:t-trash"
              canWrite={canWrite}
              page={trashPage}
              size={25}
              onPage={setTrashPage}
              extra={[
                {
                  key: 'open',
                  header: '작업 상세',
                  cell: (row) => (
                    <Link
                      className="text-text-link underline"
                      aria-label={`상세 보기 — ${row.no}`}
                      to={`${workPath(projectId, row.id)}?trash=1`}
                    >
                      상세 보기
                    </Link>
                  ),
                },
              ]}
            />
          ) : (
            <Tabs label="보기" items={VIEWS} value={view} onChange={setView}>
              {view === 'table' ? (
                <div data-design-id="PG-SCH-01:t-wbs">
                  {list.isError ? (
                    <ErrorState
                      error={list.error}
                      title="일정을 불러오지 못했습니다"
                      onRetry={() => void list.refetch()}
                    />
                  ) : (
                    <DataTable<Line>
                      label="작업 표"
                      columns={columns}
                      rows={list.data ? lines : undefined}
                      rowKey={(row) => row.id}
                      emptyText={emptyText(flat)}
                      paging={{
                        page,
                        size,
                        total: list.data?.total ?? 0,
                        showRange: true,
                        onPage: setPage,
                        sizes: PAGE_SIZES,
                        onSize: (value) => firstPage(setSize)(value),
                      }}
                      onRowClick={(row) =>
                        setSelectedId((before) => (before === row.id ? null : row.id))
                      }
                      selectedKey={selectedId ?? undefined}
                      stack
                    />
                  )}
                  {cut ? (
                    <p className="mt-2 text-md text-text-subtle">
                      펼친 작업 가운데 하위 작업이 100건을 넘는 것이 {cut}건 — 앞의 100건만
                      보입니다. 나머지는 「작업 찾기」나 상위 작업으로 좁혀 봅니다.
                    </p>
                  ) : null}
                </div>
              ) : view === 'raci' ? (
                <WorkRaci
                  key={[keyword.trim(), status, level, overdue, mine].join('|')}
                  projectId={projectId}
                  query={{
                    keyword: keyword.trim() || undefined,
                    status: status || undefined,
                    level: level || undefined,
                    overdue,
                    assigneeId: mine && myMemberId ? myMemberId : undefined,
                  }}
                  members={members}
                  canAssign={canDoIn(permissions.data, 'P-ASSIGN')}
                  selectedId={selectedId}
                  onSelect={setSelectedId}
                />
              ) : (
                <WorkDiagram
                  key={[view, keyword.trim(), status, level, overdue].join('|')}
                  projectId={projectId}
                  view={view}
                  query={{
                    keyword: keyword.trim() || undefined,
                    status: status || undefined,
                    level: level || undefined,
                    overdue,
                  }}
                  members={members}
                  mineId={mine ? myMemberId : undefined}
                  selectedId={selectedId}
                  onSelect={setSelectedId}
                  onTable={() => setView('table')}
                  emptyText={emptyText(!!keyword.trim() || !!status || !!level || overdue)}
                />
              )}
            </Tabs>
          )}
        </div>
        {selectedId ? (
          <SelectedWork
            key={selectedId}
            projectId={projectId}
            workId={selectedId}
            onClose={() => setSelectedId(null)}
          />
        ) : (
          <NextWork projectId={projectId} />
        )}
      </div>
    </div>
  );
}
