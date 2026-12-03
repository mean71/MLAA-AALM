import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';

import { HttpError } from '../../../shared/api/http-error';
import { useProjectPermissions } from '../../../shared/api/use-project-permissions';
import { formatDay, formatWhen } from '../../../shared/lib/when';
import { Button } from '../../../shared/ui/base/button';
import { Checkbox, SelectField } from '../../../shared/ui/base/field';
import { LinkButton } from '../../../shared/ui/base/link-button';
import { StatusBadge } from '../../../shared/ui/base/status-badge';
import { DataTable, type Column } from '../../../shared/ui/data-grid/data-table';
import { ErrorState } from '../../../shared/ui/state/state-panel';
import { RecordListFrame } from '../../foundation/records';
import {
  restoreDecision,
  useDecisionMembers,
  useDecisionRefresh,
  useDecisions,
  useDecisionTrash,
} from '../api/decisions';
import {
  canWriteDecisions,
  linkedText,
  SHOWN_STATUSES,
  statusTone,
  type DecisionRow,
} from '../model/decisions';

const SIZES = [25, 50, 100] as const;

const SORTS: ReadonlyArray<readonly [string, string]> = [
  ['no', '결정 번호 순'],
  ['-no', '결정 번호 거꾸로'],
  ['-dec.date', '결정일 최신 순'],
  ['dec.date', '결정일 오랜 순'],
  ['title', '제목 순'],
  ['dec.status', '상태 순'],
];

/** 결정일(연-월-일)을 화면 공통 날짜 꼴로 — 그날의 자정을 이 기기의 날짜로 읽는다(시간대에 따라 하루 밀리지 않게) */
export function decisionDay(value: unknown): string {
  return typeof value === 'string' && value ? formatDay(value + 'T00:00:00') : '';
}

/**
 * 결정 기록(ADR) 목록 — 정한 것을 번호나 제목으로 찾고, 어느 결정이 다른 결정으로 바뀌었는지 따라간다. 기본은 지금 유효한 결정만(전부 대체 · 반려 ·
 * 폐기는 「모두 보기」로). 쓰기는 편집 양식에서, 문서로 내는 것은 문서 보기에서 한다.
 */
export function DecisionsPage({ projectId }: { projectId: string }) {
  const navigate = useNavigate();
  const [search] = useSearchParams();
  const base = '/projects/' + encodeURIComponent(projectId);
  const asked = search.get('status') ?? '';
  const [keyword, setKeyword] = useState('');
  const [status, setStatus] = useState(
    (SHOWN_STATUSES as readonly string[]).includes(asked) ? asked : '',
  );
  const [owner, setOwner] = useState('');
  const [all, setAll] = useState(false);
  const [moreOpen, setMoreOpen] = useState(asked !== '');
  const [sort, setSort] = useState('no');
  const [page, setPage] = useState(1);
  const [size, setSize] = useState<(typeof SIZES)[number]>(50);
  const [trash, setTrash] = useState(false);
  const [trashPage, setTrashPage] = useState(1);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const permissions = useProjectPermissions(projectId);
  const canWrite = canWriteDecisions(permissions.data);
  const members = useDecisionMembers(projectId);
  const list = useDecisions(projectId, { keyword, status, owner, all, sort, page, size }, !trash);
  const trashed = useDecisionTrash(projectId, trashPage, trash);
  const refresh = useDecisionRefresh(projectId);
  const first = <Value,>(setter: (value: Value) => void) => {
    return (value: Value) => {
      setter(value);
      setPage(1);
    };
  };
  const memberName = (id: unknown) =>
    typeof id === 'string' && id ? (members.names.get(id) ?? '프로젝트 구성원이 아닌 사람') : '';

  const columns: Column<DecisionRow>[] = [
    {
      key: 'no',
      header: '결정 번호',
      className: 'whitespace-nowrap',
      cell: (row) => (
        <Link
          to={base + '/decisions/' + encodeURIComponent(row.id)}
          className="font-mono text-text-link underline"
        >
          {row.no}
        </Link>
      ),
    },
    { key: 'title', header: '제목', className: 'min-w-48', cell: (row) => row.title ?? '' },
    {
      key: 'status',
      header: '상태',
      cell: (row) => (
        <span className="flex flex-wrap gap-1">
          <StatusBadge tone={statusTone(row.field_values['dec.status'])}>
            {row.field_values['dec.status']}
          </StatusBadge>
          {row.superseded ? <StatusBadge tone="neutral">{row.superseded}</StatusBadge> : null}
        </span>
      ),
    },
    {
      key: 'date',
      header: '결정일',
      className: 'whitespace-nowrap',
      cell: (row) => decisionDay(row.field_values['dec.date']),
    },
    {
      key: 'owner',
      header: '담당',
      className: 'whitespace-nowrap',
      cell: (row) => memberName(row.field_values['dec.owner']),
    },
    {
      key: 'requirements',
      header: '관련 요구',
      cell: (row) =>
        (row.related_requirements ?? []).length ? (
          <span className="flex flex-col">
            {(row.related_requirements ?? []).map((item) => (
              <Link
                key={item.id}
                to={base + '/requirements/' + encodeURIComponent(item.id)}
                className="text-text-link underline"
              >
                {item.no}
              </Link>
            ))}
          </span>
        ) : (
          <span className="text-text-muted">해당 없음</span>
        ),
    },
    {
      key: 'replaces',
      header: '대체한 결정',
      cell: (row) => <LinkedDecisions base={base} items={row.replaces ?? []} />,
    },
    {
      key: 'replaced_by',
      header: '대체된 결정',
      cell: (row) => <LinkedDecisions base={base} items={row.replaced_by ?? []} />,
    },
    { key: 'version', header: '버전', cell: (row) => String(row.version) },
  ];

  const onRestore = async (id: string, version: number) => {
    setNote(null);
    try {
      await restoreDecision(id, version);
      await refresh();
      setNote({ ok: true, text: '복원했습니다' });
    } catch (error) {
      setNote({
        ok: false,
        text: error instanceof HttpError && error.detail ? error.detail : '복원하지 못했습니다',
      });
    }
  };

  return (
    <RecordListFrame<DecisionRow>
      screenId="PG-DEC-01"
      title="결정 기록(ADR)"
      titleDesignId="PG-DEC-01:title"
      headActions={
        <>
          <LinkButton data-design-id="PG-DEC-01:b-doc" to={base + '/documents/decisions'}>
            문서로 보기
          </LinkButton>
          {canWrite ? (
            <Button
              data-design-id="PG-DEC-01:b-new"
              variant="primary"
              onClick={() => void navigate(base + '/decisions/new')}
            >
              결정 기록 쓰기
            </Button>
          ) : null}
        </>
      }
      search={{
        label: '결정 찾기',
        keyword,
        onKeyword: first(setKeyword),
        moreOpen,
        onMore: () => setMoreOpen((open) => !open),
        moreDesignId: 'PG-DEC-01:q',
        filterCount: Number(status !== '') + Number(owner !== ''),
        onClear: () => {
          setKeyword('');
          setStatus('');
          setOwner('');
          setPage(1);
        },
      }}
      conditions={
        <>
          <SelectField
            label="상태"
            value={status}
            onChange={(event) => first(setStatus)(event.target.value)}
          >
            <option value="">전체</option>
            {SHOWN_STATUSES.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </SelectField>
          <SelectField
            label="담당"
            value={owner}
            onChange={(event) => first(setOwner)(event.target.value)}
          >
            <option value="">전체</option>
            {[...members.names].map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </SelectField>
        </>
      }
      toolbarStart={
        <>
          <span data-design-id="PG-DEC-01:all">
            <Checkbox
              label="모두 보기"
              hint="켜면 전부 대체 · 반려 · 폐기된 결정도 함께 보입니다"
              checked={all}
              disabled={trash}
              onChange={(event) => first(setAll)(event.target.checked)}
            />
          </span>
          <Checkbox
            label="휴지통"
            hint="켜면 버린 초안만 보입니다"
            checked={trash}
            onChange={(event) => {
              setNote(null);
              setTrash(event.target.checked);
            }}
          />
        </>
      }
      pageSize={{
        value: size,
        options: SIZES,
        onChange: (value) => first(setSize)(Number(value) as (typeof SIZES)[number]),
      }}
      sort={{ value: sort, options: SORTS, onChange: first(setSort) }}
      optional={{ columns: [], chosen: [], onToggle: () => undefined }}
      bands={
        note ? (
          <p
            role={note.ok ? 'status' : 'alert'}
            className={'mb-3 ' + (note.ok ? 'text-tone-success-fg' : 'text-tone-danger-fg')}
          >
            {note.text}
          </p>
        ) : null
      }
      body={
        trash ? (
          trashed.isError && !trashed.data ? (
            <ErrorState
              error={trashed.error}
              onRetry={() => void trashed.refetch()}
              retrying={trashed.isFetching}
            />
          ) : (
            <DataTable
              label="휴지통의 결정"
              columns={[
                {
                  key: 'no',
                  header: '결정 번호',
                  cell: (row) => <span className="font-mono">{row.no}</span>,
                },
                {
                  key: 'title',
                  header: '제목',
                  className: 'min-w-48',
                  cell: (row) => row.title ?? '',
                },
                { key: 'at', header: '옮긴 때', cell: (row) => formatWhen(row.trashed_at) },
                ...(canWrite
                  ? [
                      {
                        key: 'actions',
                        header: '줄 동작',
                        cell: (row: NonNullable<typeof trashed.data>['items'][number]) => (
                          <Button
                            aria-label={`복원 — ${row.no}`}
                            onClick={() => void onRestore(row.id, row.version)}
                          >
                            복원
                          </Button>
                        ),
                      },
                    ]
                  : []),
              ]}
              rows={trashed.data?.items}
              rowKey={(row) => row.id}
              emptyText="휴지통이 비었습니다 — 버린 초안은 여기 머뭅니다"
              paging={{
                page: trashPage,
                size: 25,
                total: trashed.data?.total ?? 0,
                onPage: setTrashPage,
              }}
            />
          )
        ) : list.isError && !list.data ? (
          <ErrorState
            error={list.error}
            title="결정 기록을 불러오지 못했습니다"
            onRetry={() => void list.refetch()}
            retrying={list.isFetching}
          />
        ) : undefined
      }
      table={{
        designId: 'PG-DEC-01:t-dec',
        label: '결정 기록 표',
        columns,
        rows: list.data?.items,
        rowKey: (row) => row.id,
        emptyText:
          status === '제안'
            ? '채택을 기다리는 결정이 없습니다 — 조건을 비워 모두 봅니다'
            : '조건에 맞는 결정 기록이 없습니다 — [결정 기록 쓰기]로 정한 것을 적습니다',
        paging: {
          page,
          size,
          total: list.data?.total ?? 0,
          showRange: true,
          onPage: setPage,
        },
      }}
    />
  );
}

/** 대체한 · 대체된 결정 — 번호(조항까지)마다 그 결정으로 가는 길 */
function LinkedDecisions({
  base,
  items,
}: {
  base: string;
  items: ReadonlyArray<{ id: string; no: string; clause?: string }>;
}) {
  if (!items.length) return <span className="text-text-muted">해당 없음</span>;
  return (
    <span className="flex flex-col">
      {items.map((item) => (
        <Link
          key={item.id + (item.clause ?? '')}
          to={base + '/decisions/' + encodeURIComponent(item.id)}
          className="text-text-link underline"
        >
          {linkedText(item)}
        </Link>
      ))}
    </span>
  );
}
