import { useState } from 'react';
import { Link, useNavigate } from 'react-router';

import { useProjectPermissions } from '../../../shared/api/use-project-permissions';
import { Button } from '../../../shared/ui/base/button';
import { SelectField } from '../../../shared/ui/base/field';
import { LinkButton } from '../../../shared/ui/base/link-button';
import { StatusBadge } from '../../../shared/ui/base/status-badge';
import { type Column } from '../../../shared/ui/data-grid/data-table';
import { ErrorState } from '../../../shared/ui/state/state-panel';
import { RecordListFrame } from '../../foundation/records';
import { useModel, useStoreNames, useTables } from '../api/data-design';
import {
  NO_SUBJECT,
  storeBands,
  subjectMap,
  tablePath,
  tabPath,
  type TableRecord,
} from '../model/data-design';
import { canWriteDesign, newValues } from '../model/forms';
import { DesignWritePanel } from './design-write';
import { DesignTrash } from './trash-panel';
import { useConditionParams } from '../../../shared/ui/list-conditions/use-condition-params';

const SIZES = [25, 50, 100] as const;
const STATES = ['초안', '승인'] as const;
const SORTS: ReadonlyArray<readonly [string, string]> = [
  ['subject', '주제 영역 순'],
  ['no', '번호 순'],
  ['-no', '번호 거꾸로'],
  ['title', '이름 순'],
];
/** 살필 것 — 걸린 수는 프로젝트 전체에서 센다(목록 응답의 빠진 것) */
const CHECKS = [
  '개인정보인데 암호화하지 않은 컬럼',
  '관련 요구 없는 테이블',
  '물리 이름 미정',
] as const;

/** 거르기 · 정렬 · 쪽 — 주소의 질의에서 읽는다(새로 고침 · 뒤로 가기에 그대로) */
function readQuery(search: URLSearchParams) {
  const rawPage = Number(search.get('page'));
  const rawSize = Number(search.get('size'));
  const sort = search.get('sort') ?? 'subject';
  const state = search.get('state') ?? '';
  return {
    keyword: search.get('q') ?? '',
    subject: search.get('subject') ?? '',
    state: (STATES as readonly string[]).includes(state) ? state : '',
    only: search.get('only') ?? '',
    view: search.get('view') === '물리' ? '물리' : '논리',
    sort: SORTS.some(([value]) => value === sort) ? sort : 'subject',
    page: Number.isSafeInteger(rawPage) && rawPage > 0 ? rawPage : 1,
    size: (SIZES as readonly number[]).includes(rawSize) ? (rawSize as (typeof SIZES)[number]) : 50,
  };
}

/**
 * 테이블 정의서 — 테이블을 이름 · 번호로 찾고, 주제 영역 · 상태로 거르고, 살필 것의 수를 본다. 왼쪽 목차는 주제 영역마다의 테이블 수(누르면 그
 * 영역만). 줄을 누르면 테이블 상세(컬럼 · 관계 · 무결성 · 추적 링크)로 간다. [테이블 만들기]는 옆 패널에서 만들고 그 상세로 간다.
 * [휴지통]은 휴지통에 옮긴 테이블 · 컬럼 · 관계 · 규칙을 보고 복원한다(공통 휴지통 목록).
 */
export function TablesTab({ projectId }: { projectId: string }) {
  const [search, setSearch, following, changed] = useConditionParams();
  const base = '/projects/' + encodeURIComponent(projectId);
  const query = readQuery(search);
  const [moreOpen, setMoreOpen] = useState(false);
  const [panel, setPanel] = useState<'new' | 'trash' | null>(null);
  const navigate = useNavigate();
  const permissions = useProjectPermissions(projectId);
  const canWrite = canWriteDesign(permissions.data);
  const update = (name: string, value: string) => {
    const next = new URLSearchParams(search);
    if (value) next.set(name, value);
    else next.delete(name);
    if (name !== 'page') next.delete('page');
    setSearch(next, { replace: name === 'q' });
  };
  const list = useTables(projectId, {
    keyword: query.keyword,
    subject: query.subject,
    state: query.state,
    sort: query.sort,
    page: query.page,
    size: query.size,
  });
  const model = useModel(projectId);
  const map = model.data ? subjectMap(model.data.tables, model.data.relations) : undefined;
  const total = model.data?.tables.length;
  const stores = storeBands(model.data?.tables ?? []);
  const storeName = useStoreNames(stores.bands.map((band) => band.storeId));
  const gaps = list.data?.gaps ?? {};
  const physical = query.view === '물리';
  const nameOf = (row: TableRecord) =>
    physical
      ? row.field_values?.['tbl.pname'] || ''
      : row.field_values?.['tbl.lname'] || row.title || '';

  const columns: Column<TableRecord>[] = [
    {
      key: 'no',
      header: '번호',
      className: 'whitespace-nowrap',
      cell: (row) => (
        <Link to={tablePath(base, row.id)} className="font-mono text-text-link underline">
          {row.no}
        </Link>
      ),
    },
    {
      key: 'name',
      header: physical ? '물리 이름' : '논리 이름',
      className: 'min-w-32',
      cell: (row) =>
        nameOf(row) ? (
          <span className={physical ? 'font-mono' : 'font-semibold text-text-strong'}>
            {nameOf(row)}
          </span>
        ) : (
          <span className="text-text-muted">미정</span>
        ),
    },
    {
      key: 'type',
      header: '유형',
      cell: (row) => (
        <StatusBadge tone="neutral">{row.field_values?.['tbl.type'] ?? ''}</StatusBadge>
      ),
    },
    {
      key: 'subject',
      header: '주제 영역',
      className: 'whitespace-nowrap',
      cell: (row) =>
        row.field_values?.['tbl.subject'] || <span className="text-text-muted">미정</span>,
    },
    {
      key: 'columns',
      header: '컬럼',
      className: 'text-right font-mono',
      cell: (row) => String(row.column_count ?? 0),
    },
    {
      key: 'req',
      header: '관련 요구',
      className: 'text-right font-mono',
      cell: (row) =>
        row.req_count ? String(row.req_count) : <span className="text-text-muted">없음</span>,
    },
    {
      key: 'desc',
      header: '설명',
      className: 'min-w-64 max-w-[36rem]',
      cell: (row) => <span className="line-clamp-2">{row.description ?? ''}</span>,
    },
    {
      key: 'state',
      header: '상태',
      cell: (row) => (
        <StatusBadge tone={row.state === '승인' ? 'success' : 'progress'}>{row.state}</StatusBadge>
      ),
    },
  ];

  return (
    <RecordListFrame<TableRecord>
      screenId="PG-DSN-21"
      title="테이블 정의서"
      titleDesignId="PG-DSN-21:title"
      titleLevel={2}
      titleNote={
        <span data-design-id="PG-DSN-21:n-hit">
          {list.data && total !== undefined
            ? list.data.total === total
              ? `테이블 ${total}`
              : `${list.data.total} / ${total}`
            : ''}
        </span>
      }
      headActions={
        <>
          <span data-design-id="PG-DSN-21:view" role="group" aria-label="보기" className="flex">
            {(['논리', '물리'] as const).map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={query.view === value}
                onClick={() => update('view', value === '논리' ? '' : value)}
                className={
                  'border border-surface-border-strong px-3 py-1 text-md first:rounded-l-md last:rounded-r-md ' +
                  (query.view === value
                    ? 'bg-state-selected font-semibold text-text-strong'
                    : 'bg-surface-raised text-text-muted hover:bg-state-hover')
                }
              >
                {value}
              </button>
            ))}
          </span>
          <LinkButton data-design-id="PG-DSN-21:l-doc" to={tabPath(base, 'documents')}>
            문서로 보기
          </LinkButton>
          <Button
            data-design-id="PG-DSN-21:del"
            aria-pressed={panel === 'trash'}
            onClick={() => setPanel(panel === 'trash' ? null : 'trash')}
          >
            휴지통
          </Button>
          {canWrite ? (
            <Button
              variant="primary"
              data-design-id="PG-DSN-21:b-new"
              disabled={panel === 'new'}
              onClick={() => setPanel('new')}
            >
              테이블 만들기
            </Button>
          ) : null}
        </>
      }
      search={{
        applying: following || (changed && list.isLoading),
        label: '테이블 찾기',
        keyword: query.keyword,
        onKeyword: (value) => update('q', value),
        keywordDesignId: 'PG-DSN-21:kw',
        moreOpen,
        onMore: () => setMoreOpen((open) => !open),
        filterCount: Number(query.subject !== '') + Number(query.state !== ''),
        onClear: () => {
          const next = new URLSearchParams(search);
          for (const name of ['q', 'subject', 'state', 'only', 'page']) next.delete(name);
          setSearch(next);
        },
      }}
      conditionsDesignId="PG-DSN-21:q"
      conditions={
        <>
          <SelectField
            label="주제 영역"
            value={query.subject}
            onChange={(event) => update('subject', event.target.value)}
          >
            <option value="">전체</option>
            {(map?.subjects ?? []).map((subject) => (
              <option key={subject.name} value={subject.name}>
                {subject.name}
              </option>
            ))}
          </SelectField>
          <SelectField
            label="상태"
            value={query.state}
            onChange={(event) => update('state', event.target.value)}
          >
            <option value="">전체</option>
            {STATES.map((state) => (
              <option key={state} value={state}>
                {state}
              </option>
            ))}
          </SelectField>
        </>
      }
      pageSize={{
        value: query.size,
        options: SIZES,
        onChange: (value) => update('size', value === '50' ? '' : value),
      }}
      sort={{
        value: query.sort,
        options: SORTS,
        onChange: (value) => update('sort', value === 'subject' ? '' : value),
      }}
      optional={{ columns: [], chosen: [], onToggle: () => undefined }}
      bands={
        <div className="mb-3 flex flex-col gap-2">
          {panel === 'new' ? (
            <DesignWritePanel
              projectId={projectId}
              kind="table"
              title="테이블 만들기"
              initialValues={newValues('table', {
                ...(query.subject && query.subject !== NO_SUBJECT
                  ? { 'tbl.subject': query.subject }
                  : {}),
              })}
              onSaved={(id) => {
                setPanel(null);
                void navigate(tablePath(base, id));
              }}
              onClose={() => setPanel(null)}
            />
          ) : null}
          {panel === 'trash' ? <DesignTrash projectId={projectId} canWrite={canWrite} /> : null}
          <div
            data-design-id="PG-DSN-21:t-db"
            className="rounded-md border border-dashed border-surface-border-strong px-3 py-1 text-md text-text-muted"
          >
            <span data-design-id="PG-DSN-21:model">모델 목표</span>
            {stores.bands.length === 0 ? (
              <>
                {' '}
                · 저장 위치 미정 — 테이블 {total ?? '…'}
                <span className="ml-2 text-text-subtle">
                  저장 위치는 아키텍처의 데이터 저장소를 이을 때 정해집니다
                </span>
              </>
            ) : (
              <ul className="mt-1" aria-label="저장 위치마다 담는 테이블 수">
                {stores.bands.map((band) => (
                  <li key={band.storeId}>
                    <span className="text-text-strong">{storeName(band.storeId)}</span> — 테이블{' '}
                    {band.count}
                  </li>
                ))}
                {stores.none > 0 ? <li>저장 위치 미정 — 테이블 {stores.none}</li> : null}
              </ul>
            )}
          </div>
          <div
            role="group"
            aria-label="살필 것 — 걸린 수(0이 좋은 수)"
            data-design-id="PG-DSN-21:only"
            className="flex flex-wrap items-center gap-2"
          >
            <span className="text-md font-semibold text-text-muted">살필 것</span>
            {CHECKS.map((name) => (
              <button
                key={name}
                type="button"
                aria-pressed={query.only === name}
                onClick={() => update('only', query.only === name ? '' : name)}
                className={
                  'flex items-center gap-2 rounded-full border px-3 py-1 text-md ' +
                  (query.only === name
                    ? 'border-brand-primary bg-state-selected text-text-strong'
                    : 'border-surface-border bg-surface-raised text-text-muted hover:bg-state-hover')
                }
              >
                {name}
                <b className={(gaps[name] ?? 0) > 0 ? 'text-tone-warning-fg' : 'text-text-strong'}>
                  {gaps[name] ?? '…'}
                </b>
              </button>
            ))}
          </div>
          {query.only ? (
            <p
              role="status"
              className="rounded-md bg-tone-info-bg px-3 py-2 text-md text-tone-info-fg"
            >
              「{query.only}」 {gaps[query.only] ?? 0} — 목록을 이 조건으로 거르는 조회는 아직
              없습니다.
              {query.only.endsWith('컬럼')
                ? ' 테이블 상세의 컬럼 표에서 개인정보 · 암호화 열로 봅니다.'
                : ' 표의 열(관련 요구 · 이름)과 테이블 상세에서 봅니다.'}
            </p>
          ) : null}
        </div>
      }
      toc={
        <nav aria-label="주제 영역" className="text-md">
          <h3 className="mb-2 font-semibold text-text-muted">주제 영역</h3>
          <ul className="flex flex-col">
            <li>
              <button
                type="button"
                aria-current={query.subject === '' ? 'true' : undefined}
                onClick={() => update('subject', '')}
                className={
                  'flex w-full justify-between rounded-md px-2 py-1 text-left hover:bg-state-hover ' +
                  (query.subject === '' ? 'bg-state-selected font-semibold text-text-strong' : '')
                }
              >
                전체 <span className="font-mono">{total ?? ''}</span>
              </button>
            </li>
            {(map?.subjects ?? []).map((subject) => (
              <li key={subject.name}>
                <button
                  type="button"
                  aria-current={query.subject === subject.name ? 'true' : undefined}
                  onClick={() => update('subject', subject.name)}
                  className={
                    'flex w-full justify-between gap-2 rounded-md px-2 py-1 text-left hover:bg-state-hover ' +
                    (query.subject === subject.name
                      ? 'bg-state-selected font-semibold text-text-strong'
                      : '')
                  }
                >
                  <span className="min-w-0">
                    {subject.name === NO_SUBJECT ? '미정' : subject.name}
                  </span>
                  <span className="font-mono">{subject.tables}</span>
                </button>
              </li>
            ))}
          </ul>
        </nav>
      }
      body={
        list.isError && !list.data ? (
          <ErrorState
            error={list.error}
            title="테이블을 불러오지 못했습니다"
            onRetry={() => void list.refetch()}
            retrying={list.isFetching}
          />
        ) : undefined
      }
      table={{
        designId: 'PG-DSN-21:t-tbl',
        label: '테이블 표',
        columns,
        rows: list.data?.items,
        rowKey: (row) => row.id,
        emptyText:
          total === 0
            ? '아직 테이블이 없습니다 — 설계 자료를 싣거나 테이블을 만들면 여기에 보입니다'
            : '거른 조건에 맞는 테이블이 없습니다 — [거르기 풀기]',
        emptyDesignId: 'PG-DSN-21:empty',
        paging: {
          page: query.page,
          size: query.size,
          total: list.data?.total ?? 0,
          showRange: true,
          onPage: (page) => update('page', page > 1 ? String(page) : ''),
        },
      }}
    />
  );
}
