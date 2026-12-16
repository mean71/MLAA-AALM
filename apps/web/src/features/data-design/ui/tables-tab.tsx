import { useState } from 'react';
import { Link, useNavigate } from 'react-router';

import { useProjectPermissions } from '../../../shared/api/use-project-permissions';
import { Button } from '../../../shared/ui/base/button';
import { SelectField } from '../../../shared/ui/base/field';
import { LinkButton } from '../../../shared/ui/base/link-button';
import { StatusBadge } from '../../../shared/ui/base/status-badge';
import { type Column, type DataTableProps } from '../../../shared/ui/data-grid/data-table';
import { ErrorState } from '../../../shared/ui/state/state-panel';
import { RecordListFrame } from '../../foundation/records';
import { useKindList, useModel, useStoreNames, useTables } from '../api/data-design';
import {
  columnList,
  columnRows,
  columnName,
  columnSides,
  nameModeOf,
  NO_SUBJECT,
  physicalName,
  shows,
  storeBands,
  subjectMap,
  tablePath,
  tabPath,
  toggleNameMode,
  type ColumnRecord,
  type ColumnRow,
  type ConstraintRecord,
  type IndexRecord,
  type NameMode,
  type TableRecord,
} from '../model/data-design';
import { canWriteDesign, newValues } from '../model/forms';
import { DesignWritePanel } from './design-write';
import { DesignTrash } from './trash-panel';
import { KeyMark } from './key-mark';
import { useConditionParams } from '../../../shared/ui/list-conditions/use-condition-params';

const SIZES = [25, 50, 100] as const;
const STATES = ['초안', '승인'] as const;
const SORTS: ReadonlyArray<readonly [string, string]> = [
  ['subject', '주제 영역 순'],
  ['no', '번호 순'],
  ['-no', '번호 거꾸로'],
  ['title', '이름 순'],
];
/** 대상 — 같은 정의서를 테이블 · 컬럼(컬럼 정의서) · 인덱스 · 제약 조건으로 본다. 주소 값 sub(빈 값 = 테이블) */
const TARGETS = ['테이블', '컬럼', '인덱스', '제약 조건'] as const;
type Target = (typeof TARGETS)[number];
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
    mode: nameModeOf(search.get('view')),
    target: ((TARGETS as readonly string[]).includes(search.get('sub') ?? '')
      ? search.get('sub')
      : '테이블') as Target,
    sort: SORTS.some(([value]) => value === sort) ? sort : 'subject',
    page: Number.isSafeInteger(rawPage) && rawPage > 0 ? rawPage : 1,
    size: (SIZES as readonly number[]).includes(rawSize) ? (rawSize as (typeof SIZES)[number]) : 50,
  };
}

/**
 * 테이블 정의서 — 대상(테이블 · 컬럼 · 인덱스 · 제약 조건)과 데이터 모델(논리 모델 · 물리 모델, 둘 다 켤 수 있음)을 고른다.
 * 둘 다면 이름 칸이 왼쪽 논리 · 오른쪽 물리로 나란히 선다. 테이블을 이름 · 번호로 찾고, 주제 영역 · 상태로 거르고, 살필 것의 수를 본다. 왼쪽 목차는 주제 영역마다의 테이블 수(누르면 그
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
  const target = query.target;
  const mode: NameMode = query.mode;
  const list = useTables(
    projectId,
    {
      keyword: query.keyword,
      subject: query.subject,
      state: query.state,
      sort: query.sort,
      page: query.page,
      size: query.size,
    },
    target === '테이블',
  );
  const model = useModel(projectId);
  // 테이블 대상의 기본 키 · 외래 키 열 — ERD 키 단계와 같은 조회(서버가 기본 키 먼저, 컬럼마다 키 역할을 실음)
  const keyModel = useModel(projectId, undefined, '키', target === '테이블');
  // 컬럼 · 인덱스 · 제약 조건 대상은 프로젝트의 컬럼을 한 번 읽는다(관계 목록의 FK 컬럼과 같은 조회 — 캐시를 함께 씀)
  const allColumns = useModel(projectId, undefined, '모두', target !== '테이블');
  const lines = useKindList(
    projectId,
    target === '인덱스' ? '색인' : '테이블 제약',
    { keyword: query.keyword, page: query.page, size: query.size },
    target === '인덱스' || target === '제약 조건',
  );
  const map = model.data ? subjectMap(model.data.tables, model.data.relations) : undefined;
  const total = model.data?.tables.length;
  const stores = storeBands(model.data?.tables ?? []);
  const storeName = useStoreNames(stores.bands.map((band) => band.storeId));
  const gaps = list.data?.gaps ?? {};
  const tablesById = new Map((allColumns.data ?? model.data)?.tables.map((t) => [t.id, t]) ?? []);
  const pill = (on: boolean) =>
    'border border-surface-border-strong px-3 py-1 text-md first:rounded-l-md last:rounded-r-md ' +
    (on
      ? 'bg-state-selected font-semibold text-text-strong'
      : 'bg-surface-raised text-text-muted hover:bg-state-hover');
  const logicalOf = (row: TableRecord) => row.field_values?.['tbl.lname'] || row.title || '';
  const missing = (text = '미정') => <span className="text-text-muted">{text}</span>;
  const tableLink = (table: TableRecord | undefined) =>
    table ? (
      <Link to={tablePath(base, table.id)} className="text-text-link underline">
        <span className="font-mono">{table.no}</span>{' '}
        {shows(mode, '논리') ? logicalOf(table) : physicalName(table) || '물리 이름 미정'}
      </Link>
    ) : (
      missing('볼 수 없는 테이블')
    );
  const nameColumns: Column<TableRecord>[] = [
    ...(shows(mode, '논리')
      ? [
          {
            key: 'name',
            header: '논리 이름',
            className: 'min-w-32',
            cell: (row: TableRecord) =>
              logicalOf(row) ? (
                <span className="font-semibold text-text-strong">{logicalOf(row)}</span>
              ) : (
                missing()
              ),
          },
        ]
      : []),
    ...(shows(mode, '물리')
      ? [
          {
            key: 'pname',
            header: '물리 이름',
            className: 'min-w-32' + (mode === '둘다' ? ' border-l border-surface-border' : ''),
            cell: (row: TableRecord) =>
              physicalName(row) ? (
                <span className="font-mono">{physicalName(row)}</span>
              ) : (
                missing()
              ),
          },
        ]
      : []),
  ];

  const primaryNames = new Map<string, string[]>();
  for (const column of keyModel.data?.columns ?? []) {
    if (!column.key_role?.startsWith('PK')) continue;
    const owner = column.field_values?.['col.table'] ?? '';
    primaryNames.set(owner, [
      ...(primaryNames.get(owner) ?? []),
      columnName(column, mode === '논리' ? '논리' : '물리') || '(물리 이름 미정)',
    ]);
  }
  // 외래 키 하나 = 이 테이블이 자식인 관계 하나
  const foreignCounts = new Map<string, number>();
  for (const relation of model.data?.relations ?? []) {
    const child = relation.field_values?.['trl.child'] ?? '';
    foreignCounts.set(child, (foreignCounts.get(child) ?? 0) + 1);
  }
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
    ...nameColumns,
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
      key: 'pk',
      header: '기본 키',
      className: 'min-w-28',
      cell: (row) => {
        if (!keyModel.data) return <span className="text-text-muted">…</span>;
        const names = primaryNames.get(row.id);
        return names?.length ? (
          <span className="font-mono">{names.join(', ')}</span>
        ) : (
          <span className="text-tone-danger-fg">없음</span>
        );
      },
    },
    {
      key: 'fk',
      header: '외래 키',
      className: 'text-right font-mono',
      cell: (row) => {
        const count = foreignCounts.get(row.id) ?? 0;
        return count ? String(count) : <span className="text-text-subtle">·</span>;
      },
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

  const filtered =
    target === '컬럼' && allColumns.data
      ? columnRows(allColumns.data.columns, allColumns.data.tables, {
          keyword: query.keyword,
          subject: query.subject,
          mode,
        })
      : undefined;
  const pageRows = filtered?.slice((query.page - 1) * query.size, query.page * query.size);
  const shownTotal =
    target === '테이블'
      ? list.data?.total
      : target === '컬럼'
        ? filtered?.length
        : lines.data?.total;
  const paging = {
    page: query.page,
    size: query.size,
    total: shownTotal ?? 0,
    showRange: true,
    onPage: (page: number) => update('page', page > 1 ? String(page) : ''),
  };
  const columnColumns: Column<ColumnRow>[] = [
    {
      key: 'table',
      header: '테이블',
      className: 'whitespace-nowrap',
      cell: (row) => tableLink(row.table),
    },
    {
      key: 'key',
      header: '키',
      // 키 역할은 서버가 기본 키 제약 · 참조 컬럼에서 계산해 준다(PK · FK · PK+FK)
      cell: (row) => <KeyMark role={row.column.key_role} />,
    },
    ...(shows(mode, '논리')
      ? [
          {
            key: 'lname',
            header: '논리 이름',
            className: 'min-w-28',
            cell: (row: ColumnRow) => {
              const sides = columnSides(row.column);
              return sides.logical === '—' ? (
                missing('—')
              ) : (
                <span className="font-semibold text-text-strong">{sides.logical}</span>
              );
            },
          },
          {
            key: 'domain',
            header: '논리 자료형(도메인)',
            cell: (row: ColumnRow) => columnSides(row.column).domain || missing(),
          },
        ]
      : []),
    ...(shows(mode, '물리')
      ? [
          {
            key: 'pname',
            header: '물리 이름',
            className: 'min-w-28' + (mode === '둘다' ? ' border-l border-surface-border' : ''),
            cell: (row: ColumnRow) => {
              const value = columnSides(row.column).physical;
              return value && value !== '—' ? (
                <span className="font-mono">{value}</span>
              ) : (
                missing(value || '미정')
              );
            },
          },
          {
            key: 'ptype',
            header: '물리 데이터 타입',
            className: 'font-mono',
            cell: (row: ColumnRow) => columnSides(row.column).type || missing(),
          },
        ]
      : []),
    {
      key: 'nn',
      header: '필수(NOT NULL)',
      cell: (row) => (row.column.field_values?.['col.notnull'] ? '예' : '아니오'),
    },
    {
      key: 'pii',
      header: '개인정보',
      cell: (row) => (row.column.field_values?.['col.pii'] ? '예' : '아니오'),
    },
    {
      key: 'enc',
      header: '암호화',
      cell: (row) => (row.column.field_values?.['col.enc'] ? '예' : '아니오'),
    },
    {
      key: 'fk',
      header: 'FK(참조 테이블 · 컬럼)',
      className: 'min-w-40',
      cell: (row) => {
        const ref = row.column.field_values?.['col.fk'];
        if (!ref) return missing('—');
        const target = columnById.get(ref);
        const owner = target ? tablesById.get(target.field_values?.['col.table'] ?? '') : undefined;
        if (!target) return missing('휴지통의 컬럼');
        const columnText = shows(mode, '논리')
          ? target.field_values?.['col.lname'] || target.title || target.no
          : target.field_values?.['col.pname'] || '물리 이름 미정';
        const tableText = owner
          ? shows(mode, '논리')
            ? logicalOf(owner)
            : physicalName(owner) || '물리 이름 미정'
          : '볼 수 없는 테이블';
        return `${tableText} · ${columnText}`;
      },
    },
  ];
  const columnById = new Map<string, ColumnRecord>(
    (allColumns.data?.columns ?? []).map((column) => [column.id, column]),
  );
  const lineIds = (row: IndexRecord | ConstraintRecord) =>
    target === '인덱스'
      ? ((row as IndexRecord).field_values?.idxc_lines ?? []).map((line) => line['idc.col'])
      : ((row as ConstraintRecord).field_values?.tcnc_lines ?? []).map((line) => line['tcc.col']);
  const ownerOf = (row: IndexRecord | ConstraintRecord) =>
    tablesById.get(
      target === '인덱스'
        ? ((row as IndexRecord).field_values?.['idx.table'] ?? '')
        : ((row as ConstraintRecord).field_values?.['tcn.table'] ?? ''),
    );
  const lineColumns: Column<IndexRecord | ConstraintRecord>[] =
    target === '인덱스'
      ? [
          {
            key: 'table',
            header: '테이블',
            className: 'whitespace-nowrap',
            cell: (row) => tableLink(ownerOf(row)),
          },
          {
            key: 'name',
            header: '인덱스 이름',
            className: 'font-mono',
            cell: (row) => row.title || row.no,
          },
          {
            key: 'cols',
            header: '컬럼(순서대로)',
            className: 'min-w-40',
            cell: (row) =>
              allColumns.data ? columnList(lineIds(row), allColumns.data.columns) : '읽는 중…',
          },
          {
            key: 'unique',
            header: '유일',
            cell: (row) => ((row as IndexRecord).field_values?.['idx.unique'] ? '예' : '아니오'),
          },
          {
            key: 'purpose',
            header: '둔 까닭',
            cell: (row) => (row as IndexRecord).field_values?.['idx.purpose'] || missing(),
          },
          {
            key: 'desc',
            header: '설명',
            className: 'min-w-48',
            cell: (row) => <span className="line-clamp-2">{row.description || '—'}</span>,
          },
        ]
      : [
          {
            key: 'table',
            header: '테이블',
            className: 'whitespace-nowrap',
            cell: (row) => tableLink(ownerOf(row)),
          },
          {
            key: 'kind',
            header: '종류',
            cell: (row) => (
              <StatusBadge tone="neutral">
                {(row as ConstraintRecord).field_values?.['tcn.kind'] ?? '미정'}
              </StatusBadge>
            ),
          },
          {
            key: 'name',
            header: '제약 이름',
            className: 'font-mono',
            cell: (row) => (row as ConstraintRecord).field_values?.['tcn.pname'] || missing(),
          },
          {
            key: 'cols',
            header: '컬럼',
            className: 'min-w-40',
            cell: (row) =>
              allColumns.data ? columnList(lineIds(row), allColumns.data.columns) : '읽는 중…',
          },
          {
            key: 'expr',
            header: '식',
            className: 'font-mono',
            cell: (row) => {
              const values = (row as ConstraintRecord).field_values;
              if (values?.['tcn.kind'] !== 'CHECK') return '—';
              return values['tcn.expr'] || missing();
            },
          },
        ];
  const frame = <Row,>(table: DataTableProps<Row> & { designId?: string }) => (
    <RecordListFrame<Row>
      screenId="PG-DSN-21"
      title="테이블 정의서"
      titleDesignId="PG-DSN-21:title"
      titleLevel={2}
      titleNote={
        <span data-design-id="PG-DSN-21:n-hit">
          {target !== '테이블'
            ? shownTotal === undefined
              ? ''
              : `${target} ${shownTotal.toLocaleString('ko-KR')}`
            : list.data && total !== undefined
              ? list.data.total === total
                ? `테이블 ${total}`
                : `${list.data.total} / ${total}`
              : ''}
        </span>
      }
      headActions={
        <>
          <span data-design-id="PG-DSN-21:sub" role="group" aria-label="대상" className="flex">
            {TARGETS.map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={target === value}
                onClick={() => update('sub', value === '테이블' ? '' : value)}
                className={pill(target === value)}
              >
                {value}
              </button>
            ))}
          </span>
          <span
            data-design-id="PG-DSN-21:view"
            role="group"
            aria-label="읽는 이름 — 논리 · 물리를 함께 켤 수 있음"
            className="flex"
          >
            {(['논리', '물리'] as const).map((side) => {
              const on = shows(mode, side);
              const next = toggleNameMode(mode, side);
              return (
                <button
                  key={side}
                  type="button"
                  aria-pressed={on}
                  aria-disabled={next === mode ? true : undefined}
                  title={next === mode ? '하나는 켜 두어야 합니다' : undefined}
                  onClick={() => {
                    if (next !== mode) update('view', next === '논리' ? '' : next);
                  }}
                  className={pill(on)}
                >
                  {side} 모델
                </button>
              );
            })}
          </span>
          <LinkButton data-design-id="PG-DSN-21:l-doc" to={tabPath(base, 'documents')}>
            문서로 보기
          </LinkButton>
          {/* 설계 ↔ 실제 DB는 탭이 아니라 보기 줄 끝의 링크로 간다 */}
          <LinkButton data-design-id="PG-DSN-21:l-cmp" to={tabPath(base, 'compare')}>
            설계 ↔ 실제 DB ›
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
        label: `${target} 찾기`,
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
            {stores.bands.length === 0 ? (
              <>
                저장 위치 미정 — 테이블 {total ?? '…'}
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
        failed ? (
          <ErrorState
            error={failed.error}
            title={`${target === '테이블' ? '테이블' : target}을 불러오지 못했습니다`}
            onRetry={() => void failed.refetch()}
            retrying={failed.isFetching}
          />
        ) : undefined
      }
      table={table}
    />
  );
  const failed =
    target === '테이블'
      ? list.isError && !list.data
        ? list
        : undefined
      : target === '컬럼'
        ? allColumns.isError && !allColumns.data
          ? allColumns
          : undefined
        : lines.isError && !lines.data
          ? lines
          : undefined;
  if (target === '컬럼')
    return frame<ColumnRow>({
      designId: 'PG-DSN-21:t-col',
      label: '컬럼 표',
      columns: columnColumns,
      rows: pageRows,
      rowKey: (row) => row.column.id,
      emptyText:
        allColumns.data?.columns.length === 0
          ? '아직 컬럼이 없습니다 — 테이블 상세에서 컬럼을 더하면 여기에 보입니다'
          : '거른 조건에 맞는 컬럼이 없습니다 — [거르기 풀기]',
      emptyDesignId: 'PG-DSN-21:empty',
      paging,
    });
  if (target === '인덱스' || target === '제약 조건')
    return frame<IndexRecord | ConstraintRecord>({
      // 인덱스 · 제약 조건 표는 화면 설계에 따로 항목이 없어 대상(sub)에 딸린 표로 둔다
      label: target === '인덱스' ? '인덱스 표' : '제약 조건 표',
      columns: lineColumns,
      rows: lines.data?.items,
      rowKey: (row) => row.id,
      emptyText:
        target === '인덱스'
          ? '인덱스가 없습니다 — 테이블 상세의 인덱스 표에서 더합니다'
          : '제약 조건이 없습니다 — 테이블 상세의 키 · 제약 표에서 더합니다',
      emptyDesignId: 'PG-DSN-21:empty',
      paging,
    });
  return frame<TableRecord>({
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
    paging,
  });
}
