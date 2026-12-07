import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';

import { formatWhen } from '../../../shared/lib/when';
import { StatusBadge } from '../../../shared/ui/base/status-badge';
import type { Column } from '../../../shared/ui/data-grid/data-table';
import { ErrorState } from '../../../shared/ui/state/state-panel';
import { RecordListFrame } from '../../foundation/records';
import { useScreenNames, useScreens } from '../api/screens';
import { screenRowOf, stateTone, type ScreenRow } from '../model/screens';

const SIZES = [25, 50, 100] as const;

const SORTS: ReadonlyArray<readonly [string, string]> = [
  ['no', '등록 순'],
  ['-no', '등록 거꾸로'],
  ['title', '이름 순'],
];

function readQuery(search: URLSearchParams) {
  const rawPage = Number(search.get('page'));
  const rawSize = Number(search.get('size'));
  const sort = search.get('sort') ?? 'no';
  return {
    keyword: search.get('q') ?? '',
    sort: SORTS.some(([value]) => value === sort) ? sort : 'no',
    page: Number.isSafeInteger(rawPage) && rawPage > 0 ? rawPage : 1,
    size: (SIZES as readonly number[]).includes(rawSize) ? (rawSize as (typeof SIZES)[number]) : 50,
  };
}

/**
 * 화면 목록(읽기) — 프로젝트의 화면을 번호 · 이름으로 찾아 화면 상세 설계로 들어간다. 화면을 만들고 고치는 일은 이 판에 없다.
 */
export function ScreenListPage({ projectId }: { projectId: string }) {
  const [search, setSearch] = useSearchParams();
  const navigate = useNavigate();
  const query = readQuery(search);
  const [moreOpen, setMoreOpen] = useState(false);
  const screens = useScreens(projectId, query);
  const base = `/projects/${projectId}/design/screens`;
  const rows = screens.data?.items.map(screenRowOf);
  const onPage = new Map(rows?.map((r) => [r.id, r]) ?? []);
  const missing = [
    ...new Set(
      (rows ?? []).map((r) => r.parentId).filter((id): id is string => !!id && !onPage.has(id)),
    ),
  ];
  const names = useScreenNames(missing);
  const parentText = (id: string | undefined) => {
    if (!id) return '';
    const row = onPage.get(id);
    if (row) return [row.extNo, row.title].filter(Boolean).join(' ');
    const name = names.get(id);
    return name ? [name.ext ?? name.no, name.title].filter(Boolean).join(' ') : '…';
  };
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
      cell: (row) => parentText(row.parentId) || '없음',
      phone: false,
    },
    {
      key: 'state',
      header: '상태',
      cell: (row) => <StatusBadge tone={stateTone(row.state)}>{row.state}</StatusBadge>,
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
        label: '화면 찾기',
        keyword: query.keyword,
        onKeyword: (value) => update('q', value),
        keywordDesignId: 'PG-DSN-11:kw',
        moreOpen,
        onMore: () => setMoreOpen((open) => !open),
        filterCount: 0,
        onClear: () => {
          const next = new URLSearchParams(search);
          for (const name of ['q', 'page']) next.delete(name);
          setSearch(next);
        },
      }}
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
        screens.isError && !screens.data ? (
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
        emptyText: query.keyword ? '찾는 말에 맞는 화면이 없습니다' : '화면이 아직 없습니다',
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
