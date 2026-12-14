import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';

import { canWriteKind, useProjectPermissions } from '../../../shared/api/use-project-permissions';
import { formatWhen } from '../../../shared/lib/when';
import { Button } from '../../../shared/ui/base/button';
import { Checkbox, SelectField } from '../../../shared/ui/base/field';
import { StatusBadge } from '../../../shared/ui/base/status-badge';
import type { Column } from '../../../shared/ui/data-grid/data-table';
import { ErrorState } from '../../../shared/ui/state/state-panel';
import { RecordListFrame, TrashList } from '../../foundation/records';
import { useScreens } from '../api/screens';
import { PAGE_KINDS } from '../model/screen-write';
import { screenRowOf, stateTone, type ScreenRow } from '../model/screens';
import { ScreenHeadPanel } from './screen-panels';
import { useConditionParams } from '../../../shared/ui/list-conditions/use-condition-params';

const SIZES = [25, 50, 100] as const;

const SORTS: ReadonlyArray<readonly [string, string]> = [
  ['no', '화면 번호 순'],
  ['-no', '화면 번호 거꾸로'],
  ['title', '이름 순'],
];

const STATES = ['초안', '승인', '승인 뒤 고침'] as const;

function readQuery(search: URLSearchParams) {
  const rawPage = Number(search.get('page'));
  const rawSize = Number(search.get('size'));
  const sort = search.get('sort') ?? 'no';
  const state = search.get('state') ?? '';
  return {
    keyword: search.get('q') ?? '',
    pageKind: search.get('kind') ?? '',
    state: (STATES as readonly string[]).includes(state) ? state : '',
    noDesign: search.get('only') === 'nodesign',
    sort: SORTS.some(([value]) => value === sort) ? sort : 'no',
    page: Number.isSafeInteger(rawPage) && rawPage > 0 ? rawPage : 1,
    size: (SIZES as readonly number[]).includes(rawSize) ? (rawSize as (typeof SIZES)[number]) : 50,
  };
}

/**
 * 화면 목록 — 프로젝트의 화면을 번호 · 이름으로 찾아 화면 상세 설계로 들어간다. 화면을 만들고(옆 패널), 휴지통의 화면을 되살린다.
 */
export function ScreenListPage({ projectId }: { projectId: string }) {
  const [search, setSearch, following, changed] = useConditionParams();
  const navigate = useNavigate();
  const query = readQuery(search);
  const [moreOpen, setMoreOpen] = useState(false);
  const permissions = useProjectPermissions(projectId);
  const canWrite = canWriteKind(permissions.data, '화면');
  const [making, setMaking] = useState(false);
  const [trashPage, setTrashPage] = useState(1);
  const [trashOpen, setTrashOpen] = useState(false);
  const trashed = (useLocation().state as { trashed?: boolean } | null)?.trashed === true;
  const screens = useScreens(projectId, query);
  const base = `/projects/${projectId}/design/screens`;
  const rows = screens.data?.items.map(screenRowOf);
  const update = (name: string, value: string) => {
    const next = new URLSearchParams(search);
    if (value) next.set(name, value);
    else next.delete(name);
    if (name !== 'page') next.delete('page');
    setSearch(next, { replace: true });
  };
  const columns: ReadonlyArray<Column<ScreenRow>> = [
    {
      key: 'no',
      header: '번호',
      className: 'font-mono whitespace-nowrap',
      cell: (row) => row.extNo || row.no,
    },
    {
      key: 'title',
      header: '이름',
      cell: (row) => (
        <Link className="text-text-link underline" to={`${base}/${row.id}`}>
          {row.title}
        </Link>
      ),
    },
    { key: 'kind', header: '종류', cell: (row) => row.pageKind || '적지 않음' },
    {
      key: 'parent',
      header: '부모',
      cell: (row) => row.parent || '없음',
      phone: false,
    },
    {
      key: 'state',
      header: '상태',
      cell: (row) => <StatusBadge tone={stateTone(row.state)}>{row.state}</StatusBadge>,
    },
    {
      key: 'design',
      header: '화면 설계서',
      className: 'whitespace-nowrap',
      cell: (row) => (row.hasDesign ? '있음' : '없음'),
    },
    {
      key: 'at',
      header: '바뀐 날',
      className: 'whitespace-nowrap',
      cell: (row) => (row.changedAt ? formatWhen(row.changedAt) : ''),
      phone: false,
    },
  ];
  return (
    <RecordListFrame<ScreenRow>
      screenId="PG-DSN-11"
      title="화면 설계"
      titleDesignId="PG-DSN-11:title"
      titleNote={
        screens.data ? (
          <span data-design-id="PG-DSN-11:n-hit">화면 {screens.data.total}</span>
        ) : undefined
      }
      search={{
        applying: following || (changed && screens.isLoading),
        label: '화면 찾기',
        keyword: query.keyword,
        onKeyword: (value) => update('q', value),
        keywordDesignId: 'PG-DSN-11:kw',
        moreOpen,
        onMore: () => setMoreOpen((open) => !open),
        filterCount: [query.pageKind, query.state, query.noDesign].filter(Boolean).length,
        onClear: () => {
          const next = new URLSearchParams(search);
          for (const name of ['q', 'kind', 'state', 'only', 'page']) next.delete(name);
          setSearch(next);
        },
      }}
      headActions={
        canWrite ? (
          <span className="flex flex-wrap gap-2">
            <Button
              aria-pressed={trashOpen}
              onClick={() => {
                setMaking(false);
                setTrashOpen((open) => !open);
              }}
            >
              {trashOpen ? '화면 목록 보기' : '휴지통'}
            </Button>
            <Button
              data-design-id="PG-DSN-11:b-new"
              variant="primary"
              disabled={making}
              onClick={() => {
                setTrashOpen(false);
                setMaking(true);
              }}
            >
              화면 만들기
            </Button>
          </span>
        ) : undefined
      }
      bands={
        trashed ? (
          <p role="status" className="text-tone-success-fg">
            휴지통으로 옮겼습니다
          </p>
        ) : undefined
      }
      side={
        making ? (
          <ScreenHeadPanel
            projectId={projectId}
            onClose={() => setMaking(false)}
            onDone={(outcome) => {
              if (outcome.kind === 'saved')
                void navigate(`${base}/${outcome.recordId}`, { state: { made: true } });
            }}
          />
        ) : undefined
      }
      conditionsDesignId="PG-DSN-11:q"
      conditions={
        <>
          <SelectField
            label="종류"
            value={query.pageKind}
            onChange={(event) => update('kind', event.target.value)}
          >
            <option value="">전체</option>
            {PAGE_KINDS.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </SelectField>
          <SelectField
            label="상태"
            value={query.state}
            onChange={(event) => update('state', event.target.value)}
          >
            <option value="">전체</option>
            {STATES.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </SelectField>
        </>
      }
      toolbarStart={
        <span data-design-id="PG-DSN-11:only">
          <Checkbox
            label="화면 설계서 없는 화면만"
            checked={query.noDesign}
            onChange={(event) => update('only', event.target.checked ? 'nodesign' : '')}
          />
        </span>
      }
      pageSize={{
        value: query.size,
        options: SIZES,
        onChange: (value) => update('size', value === '50' ? '' : value),
      }}
      sort={{
        value: query.sort,
        options: SORTS,
        onChange: (value) => update('sort', value === 'no' ? '' : value),
      }}
      optional={{ columns: [], chosen: [], onToggle: () => undefined }}
      body={
        trashOpen ? (
          <TrashList
            projectId={projectId}
            kind="화면"
            label="휴지통의 화면"
            canWrite={canWrite}
            page={trashPage}
            size={50}
            onPage={setTrashPage}
            onRestored={() => void screens.refetch()}
          />
        ) : screens.isError && !screens.data ? (
          <ErrorState
            error={screens.error}
            onRetry={() => void screens.refetch()}
            retrying={screens.isFetching}
          />
        ) : undefined
      }
      table={{
        designId: 'PG-DSN-11:t-list',
        label: '화면 목록',
        columns,
        rows,
        rowKey: (row) => row.id,
        emptyText:
          query.keyword || query.pageKind || query.state || query.noDesign
            ? '조건에 맞는 화면이 없습니다'
            : '화면이 아직 없습니다',
        emptyDesignId: 'PG-DSN-11:empty',
        onRowClick: (row) => void navigate(`${base}/${row.id}`),
        paging: screens.data
          ? {
              page: query.page,
              size: query.size,
              total: screens.data.total,
              showRange: true,
              onPage: (page) => update('page', page === 1 ? '' : String(page)),
            }
          : undefined,
      }}
    />
  );
}
