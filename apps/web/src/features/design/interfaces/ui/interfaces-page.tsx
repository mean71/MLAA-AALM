import { Fragment, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';

import type {
  InterfaceErrorCodeItem,
  InterfaceItem,
  InterfaceQueryItem,
  InterfaceSummary,
} from '../../../../shared/api/generated/types.gen';
import { cn } from '../../../../shared/lib/cn';
import { Button } from '../../../../shared/ui/base/button';
import { Checkbox, SelectField } from '../../../../shared/ui/base/field';
import { Skeleton } from '../../../../shared/ui/base/skeleton';
import { StatusBadge } from '../../../../shared/ui/base/status-badge';
import { Tabs } from '../../../../shared/ui/base/tabs';
import { ListConditionBar } from '../../../../shared/ui/list-conditions/list-condition-bar';
import { ErrorState } from '../../../../shared/ui/state/state-panel';
import {
  useInterfaceErrorCodes,
  useInterfaceOperations,
  useInterfaceQueries,
  useInterfaceSummary,
} from '../api/interfaces';
import {
  filterCount,
  groupByTag,
  METHODS,
  readQuery,
  SIZES,
  stateTone,
  type InterfaceListQuery,
  type InterfaceTab,
  type InterfaceView,
} from '../model/interfaces';
import { TrashConfirm, TrashList, trashSummary } from '../../../foundation/records';
import { ApiWritePanel, useCanWriteApi } from './api-write';
import { ErrorCodeWritePanel, useCanWriteErrorCode } from './error-code-write';
import { QueryWritePanel, useCanWriteQuery } from './query-write';
import { InterfaceDetailPanel } from './interface-detail';
import { MethodChip, Pager } from './parts';
import { InterfaceDocument } from './interface-document';

const TAB_ITEMS: ReadonlyArray<{ id: InterfaceTab; label: string; note: string }> = [
  { id: 'provide', label: '제공', note: '이 앱이 바깥에 내놓는 것 — 연산(조회 정의)과 HTTP 경로' },
  { id: 'external', label: '외부 연계', note: '이 앱이 바깥에서 쓰는 것' },
  { id: 'errors', label: '오류 코드', note: '실패 응답의 이유 코드 · HTTP 상태 · 쓰는 경로' },
  { id: 'document', label: '문서', note: '인터페이스 정의서 — 종이 모양으로 읽는다' },
];

/** 표의 틀 — 머리 줄은 굴려도 위에 남는다(가로로 넘치는 칸은 줄을 감는다) */
function Table({ label, head, children }: { label: string; head: ReactNode; children: ReactNode }) {
  return (
    <div className="rounded-card border border-surface-border bg-surface-raised overflow-x-clip">
      <table aria-label={label} className="w-full border-collapse text-md">
        <thead className="sticky top-0 z-10 bg-table-header-bg">{head}</thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

const TH =
  'border-b border-table-border px-3 py-2 text-left text-sm font-bold whitespace-nowrap text-text-muted';
const TD = 'border-b border-surface-divider px-3 py-2 align-top text-text-default';

function LoadingRows({ span }: { span: number }) {
  return (
    <tr>
      <td colSpan={span} className="p-3">
        <div role="status" aria-label="불러오는 중" className="flex flex-col gap-2">
          <Skeleton className="h-6 w-full" />
          <Skeleton className="h-6 w-full" />
          <Skeleton className="h-6 w-full" />
        </div>
      </td>
    </tr>
  );
}

function EmptyRow({ span, text, designId }: { span: number; text: string; designId?: string }) {
  return (
    <tr>
      <td
        colSpan={span}
        data-design-id={designId}
        className="px-3 py-8 text-center text-text-muted"
      >
        {text}
      </td>
    </tr>
  );
}

/** 현황 띠 — 열 때 계산한 수. 누르면 그것만 본다(0이면 누르지 못함) */
function SummaryStrip({
  summary,
  onPick,
}: {
  summary: InterfaceSummary | undefined;
  onPick: (view: InterfaceView, pair: string) => void;
}) {
  const tiles: ReadonlyArray<{
    label: string;
    value?: number;
    of?: number;
    note?: string;
    pick?: () => void;
  }> = [
    { label: '조회 정의', value: summary?.queries, note: '연산 목록' },
    { label: 'HTTP 경로', value: summary?.apis, note: 'API' },
    {
      label: '경로를 짝지은 정의',
      value: summary?.queries_paired,
      of: summary?.queries,
      pick: () => onPick('ops', '있음'),
    },
    {
      label: '짝지은 연산이 있는 경로',
      value: summary?.apis_paired,
      of: summary?.apis,
      pick: () => onPick('paths', '있음'),
    },
    { label: '본문이 정해진 경로', value: summary?.apis_with_body, of: summary?.apis },
    {
      label: '원천 없는 응답 칸',
      value: summary?.response_fields_without_source,
      of: summary?.response_fields,
      note: '컬럼 · 계산 규칙 없음',
    },
  ];
  return (
    <section
      aria-label="현황"
      data-design-id="PG-DSN-30:d-strip"
      className="mb-3 grid grid-cols-2 overflow-hidden rounded-card border border-surface-border bg-surface-raised tablet:grid-cols-3 desktop:grid-cols-6"
    >
      {tiles.map((tile) => {
        const body = (
          <>
            <span className="block truncate text-sm text-text-muted">{tile.label}</span>
            <span className="mt-1 flex flex-wrap items-baseline gap-x-1">
              <b className="font-mono text-2xl whitespace-nowrap text-text-strong">
                {tile.value === undefined ? '…' : tile.value}
              </b>
              {tile.of !== undefined ? (
                <span className="font-mono text-md whitespace-nowrap text-text-muted">
                  / {tile.of}
                </span>
              ) : null}
              {tile.note ? <span className="text-sm text-text-subtle">{tile.note}</span> : null}
            </span>
          </>
        );
        const cell =
          'border-b border-r border-surface-divider px-4 py-3 text-left desktop:border-b-0';
        return tile.pick && tile.value ? (
          <button
            key={tile.label}
            type="button"
            onClick={tile.pick}
            className={cn(cell, 'hover:bg-state-hover')}
          >
            {body}
          </button>
        ) : (
          <div key={tile.label} className={cell}>
            {body}
          </div>
        );
      })}
    </section>
  );
}

/** 모듈 분포 — 소속 모듈마다 API 수. 정해진 모듈이 없으면 「모듈 미정 n」 하나 */
function ModuleStrip({ summary }: { summary: InterfaceSummary | undefined }) {
  if (!summary) return null;
  return (
    <section
      aria-label="모듈 분포"
      data-design-id="PG-DSN-30:d-mods"
      className="mb-4 flex flex-wrap items-center gap-2 text-md"
    >
      <span className="text-text-muted">모듈 분포</span>
      {summary.modules.map((module) => (
        <span
          key={module.id ?? 'none'}
          className="rounded-full border border-surface-border bg-surface-raised px-3 py-0.5"
        >
          {module.name ?? '모듈 미정'} <b className="font-mono">{module.count}</b>
        </span>
      ))}
      {summary.modules.length === 1 && !summary.modules[0]?.name ? (
        <span className="text-sm text-text-subtle">
          소속 모듈은 인터페이스마다 고르면 여기에서 갈라집니다
        </span>
      ) : null}
    </section>
  );
}

/**
 * 인터페이스 설계 — 이 앱이 내놓는 연산과 HTTP 경로를 찾고(현황 · 조건), 줄을 펼쳐 요청 · 응답 칸과 오류 코드를 읽고, 이어진 요구 · 조회 정의로 건너가고,
 * 문서로 읽는다. 경로와 오류 코드는 여기서 만들고 고친다(공통 기록 쓰기).
 */
export function InterfacesPage({ projectId }: { projectId: string }) {
  const [search, setSearch] = useSearchParams();
  const query = readQuery(search);
  const summary = useInterfaceSummary(projectId);
  /** 조건 하나를 바꾼다 — 빈 값은 주소에서 빼고, 쪽이 아닌 조건을 바꾸면 1쪽으로 */
  const update = (changes: Record<string, string>) => {
    const next = new URLSearchParams(search);
    for (const [name, value] of Object.entries(changes)) {
      if (value) next.set(name, value);
      else next.delete(name);
    }
    if (!('page' in changes)) next.delete('page');
    if (!('open' in changes) && !('page' in changes)) next.delete('open');
    setSearch(next, { replace: 'q' in changes });
  };
  const note = TAB_ITEMS.find((item) => item.id === query.tab)?.note;
  return (
    <div data-screen-id="PG-DSN-30">
      <header className="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h1 data-design-id="PG-DSN-30:title" className="text-2xl font-bold text-text-strong">
          인터페이스 설계
        </h1>
        <span className="rounded-md bg-tone-success-bg px-2 text-sm font-semibold text-tone-success-fg">
          설계 › 백엔드
        </span>
        {summary.data ? (
          <span className="text-md text-text-muted">
            경로 {summary.data.apis} · 조회 정의 {summary.data.queries} · 오류 코드{' '}
            {summary.data.error_codes}
          </span>
        ) : null}
      </header>
      {summary.isError && !summary.data ? (
        <ErrorState
          error={summary.error}
          title="인터페이스를 불러오지 못했습니다"
          onRetry={() => void summary.refetch()}
          retrying={summary.isFetching}
        />
      ) : (
        <>
          <SummaryStrip
            summary={summary.data}
            onPick={(view, pair) => update({ tab: 'provide', view, pair })}
          />
          <ModuleStrip summary={summary.data} />
        </>
      )}
      <div data-design-id="PG-DSN-30:tabs">
        <Tabs
          label="인터페이스 설계의 탭"
          items={TAB_ITEMS.map(({ id, label }) => ({ id, label }))}
          value={query.tab}
          onChange={(tab) => update({ tab: tab === 'provide' ? '' : tab, view: '', pair: '' })}
        >
          <p className="mb-3 text-md text-text-muted">{note}</p>
          {query.tab === 'provide' ? (
            <ProvidePanel
              projectId={projectId}
              query={query}
              summary={summary.data}
              update={update}
            />
          ) : query.tab === 'errors' ? (
            <ErrorCodesPanel projectId={projectId} query={query} update={update} />
          ) : query.tab === 'external' ? (
            <ExternalPanel count={summary.data?.external} />
          ) : (
            <InterfaceDocument projectId={projectId} summary={summary.data} />
          )}
        </Tabs>
      </div>
    </div>
  );
}

type Update = (changes: Record<string, string>) => void;

function ProvidePanel({
  projectId,
  query,
  summary,
  update,
}: {
  projectId: string;
  query: InterfaceListQuery;
  summary: InterfaceSummary | undefined;
  update: Update;
}) {
  const [open, setOpen] = useState(false);
  // 경로 더하기 옆 패널
  const [writing, setWriting] = useState(false);
  const canWrite = useCanWriteApi(projectId);
  const canWriteQuery = useCanWriteQuery(projectId);
  // 조회 정의 옆 패널(id가 없으면 새로 만들기) · 휴지통으로 옮길 조회 정의 · 한 일의 결과 글
  const [queryWriting, setQueryWriting] = useState<{ id?: string } | null>(null);
  const [queryTrashing, setQueryTrashing] = useState<InterfaceQueryItem | null>(null);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const paths = query.view === 'paths';
  const filters = (
    <>
      {paths ? (
        <>
          <SelectField
            label="메서드"
            value={query.method}
            onChange={(event) => update({ method: event.target.value })}
          >
            <option value="">메서드 전체</option>
            {METHODS.map((method) => (
              <option key={method} value={method}>
                {method}
              </option>
            ))}
          </SelectField>
          <SelectField
            label="묶음"
            value={query.tag}
            onChange={(event) => update({ tag: event.target.value })}
          >
            <option value="">묶음 전체</option>
            {(summary?.tags ?? [])
              .filter((tag) => tag.name)
              .map((tag) => (
                <option key={tag.name} value={tag.name}>
                  {tag.name} ({tag.count})
                </option>
              ))}
          </SelectField>
        </>
      ) : null}
      <SelectField
        label="짝"
        value={query.pair}
        onChange={(event) => update({ pair: event.target.value })}
      >
        <option value="">짝 전체</option>
        <option value="있음">{paths ? '연산과 짝지은 경로' : '경로를 짝지은 정의'}</option>
        <option value="없음">{paths ? '연산과 짝이 없는 경로' : '경로 짝이 없는 정의'}</option>
      </SelectField>
    </>
  );
  return (
    <section aria-label="제공">
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <div
          role="group"
          aria-label="보기"
          data-design-id="PG-DSN-30:view"
          className="inline-flex overflow-hidden rounded-md border border-surface-border-strong"
        >
          {(
            [
              ['ops', '연산 목록'],
              ['paths', 'HTTP 경로'],
            ] as const
          ).map(([view, label]) => (
            <button
              key={view}
              type="button"
              aria-pressed={query.view === view}
              onClick={() => update({ view: view === 'paths' ? '' : view, method: '', tag: '' })}
              className={cn(
                'px-4 py-1.5 text-md font-semibold',
                query.view === view
                  ? 'bg-state-selected text-text-strong'
                  : 'bg-surface-raised text-text-muted hover:bg-state-hover',
              )}
            >
              {label}
            </button>
          ))}
        </div>
        {paths && canWrite && !query.bin ? (
          <Button
            data-design-id="PG-DSN-30:b-new"
            variant="primary"
            className="ml-auto"
            disabled={writing}
            onClick={() => setWriting(true)}
          >
            경로 더하기
          </Button>
        ) : null}
        {!paths && canWriteQuery && !query.bin ? (
          <Button
            data-design-id="PG-DSN-30:b-qnew"
            variant="primary"
            className="ml-auto"
            disabled={queryWriting !== null}
            onClick={() => {
              setNote(null);
              setQueryTrashing(null);
              setQueryWriting({});
            }}
          >
            조회 정의 더하기
          </Button>
        ) : null}
      </div>
      {note ? (
        <p
          role={note.ok ? 'status' : 'alert'}
          className={cn('mb-3 text-md', note.ok ? 'text-tone-success-fg' : 'text-tone-danger-fg')}
        >
          {note.text}
        </p>
      ) : null}
      <p data-design-id="PG-DSN-30:d-impl" className="mb-2 text-md text-text-muted">
        이 목록은 설계한 인터페이스입니다. 구현된 API는 프로젝트의 API 문서에서 확인합니다 — 이
        프로젝트에 적힌 API 문서 주소가 없습니다
      </p>
      <ListConditionBar
        label={paths ? 'HTTP 경로 찾기' : '연산 찾기'}
        keyword={{
          value: query.keyword,
          onChange: (value) => update({ q: value }),
          designId: 'PG-DSN-30:q',
        }}
        filters={filters}
        filterCount={filterCount(query)}
        onClear={() => update({ q: '', method: '', tag: '', pair: '' })}
        open={open}
        onToggle={() => setOpen(!open)}
        tools={
          <>
            <span data-design-id="PG-COM-12:f-bin">
              <Checkbox
                label="휴지통"
                checked={query.bin}
                onChange={(event) => {
                  setWriting(false);
                  setQueryWriting(null);
                  setQueryTrashing(null);
                  setNote(null);
                  update({ bin: event.target.checked ? '1' : '' });
                }}
              />
            </span>
            <SelectField
              label="쪽 크기"
              value={query.size}
              onChange={(event) =>
                update({ size: event.target.value === '50' ? '' : event.target.value })
              }
            >
              {SIZES.map((size) => (
                <option key={size} value={size}>
                  {size}줄씩
                </option>
              ))}
            </SelectField>
          </>
        }
      />
      {paths && query.bin ? (
        <TrashList
          projectId={projectId}
          kind="API"
          label="휴지통의 인터페이스"
          canWrite={canWrite}
          page={query.page}
          size={query.size}
          onPage={(page) => update({ page: page > 1 ? String(page) : '' })}
        />
      ) : paths ? (
        <div className="body-split">
          <div className="split-pair">
            <div className="w-full min-w-0 flex-1">
              <PathsTable projectId={projectId} query={query} summary={summary} update={update} />
            </div>
            {writing ? (
              <ApiWritePanel
                projectId={projectId}
                onClose={() => setWriting(false)}
                onSaved={(id) => {
                  setWriting(false);
                  update({ q: '', method: '', tag: '', pair: '', open: id });
                }}
              />
            ) : null}
          </div>
        </div>
      ) : query.bin ? (
        <TrashList
          projectId={projectId}
          kind="조회 정의"
          label="휴지통의 조회 정의"
          canWrite={canWriteQuery}
          page={query.page}
          size={query.size}
          onPage={(page) => update({ page: page > 1 ? String(page) : '' })}
        />
      ) : (
        <div className="body-split">
          <div className="split-pair">
            <div className="w-full min-w-0 flex-1">
              {queryTrashing ? (
                <div className="mb-3">
                  {queryTrashing.apis.length > 0 ? (
                    <p role="status" className="mb-2 text-md font-semibold text-text-strong">
                      이 조회 정의({queryTrashing.no})와 짝지은 경로가 {queryTrashing.apis.length}곳
                      있습니다 — 옮기면 그 경로들은 연산과 짝이 없는 경로로 보입니다
                    </p>
                  ) : null}
                  <TrashConfirm
                    projectId={projectId}
                    targets={[
                      {
                        id: queryTrashing.id,
                        no: queryTrashing.no,
                        title: queryTrashing.title ?? queryTrashing.no,
                        version: queryTrashing.version,
                      },
                    ]}
                    onCancel={() => setQueryTrashing(null)}
                    onDone={(results) => {
                      setQueryTrashing(null);
                      const summary = trashSummary(results);
                      setNote(
                        summary.failed
                          ? { ok: false, text: summary.failed }
                          : { ok: true, text: '휴지통으로 옮겼습니다 — 「휴지통」에서 복원합니다' },
                      );
                    }}
                  />
                </div>
              ) : null}
              <OpsTable
                projectId={projectId}
                query={query}
                update={update}
                canWrite={canWriteQuery}
                onEdit={(item) => {
                  setNote(null);
                  setQueryTrashing(null);
                  setQueryWriting({ id: item.id });
                }}
                onTrash={(item) => {
                  setNote(null);
                  setQueryWriting(null);
                  setQueryTrashing(item);
                }}
              />
            </div>
            {queryWriting ? (
              <QueryWritePanel
                key={queryWriting.id ?? 'new'}
                projectId={projectId}
                recordId={queryWriting.id}
                onClose={() => setQueryWriting(null)}
                onSaved={(id) => {
                  setQueryWriting(null);
                  setNote({ ok: true, text: '저장했습니다' });
                  update({ q: '', pair: '', open: id });
                }}
              />
            ) : null}
          </div>
        </div>
      )}
    </section>
  );
}

function PathsTable({
  projectId,
  query,
  summary,
  update,
}: {
  projectId: string;
  query: InterfaceListQuery;
  summary: InterfaceSummary | undefined;
  update: Update;
}) {
  const list = useInterfaceOperations(projectId, query);
  const span = 6;
  if (list.isError && !list.data)
    return (
      <ErrorState
        error={list.error}
        title="인터페이스를 불러오지 못했습니다"
        onRetry={() => void list.refetch()}
        retrying={list.isFetching}
      />
    );
  const tagTotal = (tag: string) => summary?.tags.find((item) => (item.name ?? '') === tag)?.count;
  const toggle = (item: InterfaceItem) => update({ open: query.open === item.id ? '' : item.id });
  return (
    <div data-design-id="PG-DSN-30:t-api">
      <Table
        label="경로 표"
        head={
          <tr>
            <th scope="col" className={TH}>
              메서드
            </th>
            <th scope="col" className={TH}>
              경로 · 이름
            </th>
            <th scope="col" className={TH}>
              짝지은 연산
            </th>
            <th scope="col" className={TH}>
              권한(행위)
            </th>
            <th scope="col" className={cn(TH, 'hidden tablet:table-cell')}>
              본문
            </th>
            <th scope="col" className={cn(TH, 'hidden tablet:table-cell')}>
              상태 · 버전
            </th>
          </tr>
        }
      >
        {!list.data ? (
          <LoadingRows span={span} />
        ) : list.data.items.length === 0 ? (
          <EmptyRow
            span={span}
            text={
              summary?.apis === 0
                ? '아직 적힌 인터페이스가 없습니다'
                : '조건에 맞는 경로가 없습니다 — 거르기를 풀어 보세요'
            }
          />
        ) : (
          groupByTag(list.data.items).map((group) => (
            <Fragment key={group.tag + group.items[0]?.id}>
              <tr className="bg-surface-sunken">
                <th
                  scope="rowgroup"
                  colSpan={span}
                  className="border-b border-surface-divider px-3 py-1.5 text-left text-md font-bold text-text-strong"
                >
                  {group.tag || '묶음 없음'}{' '}
                  <span className="font-mono text-sm font-regular text-text-muted">
                    {tagTotal(group.tag) ?? group.items.length}건
                  </span>
                </th>
              </tr>
              {group.items.map((item) => {
                const opened = query.open === item.id;
                return (
                  <Fragment key={item.id}>
                    <tr
                      className={cn(
                        'cursor-pointer',
                        opened
                          ? 'border-l-2 border-state-selected-border bg-state-selected'
                          : 'hover:bg-table-row-hover',
                      )}
                      onClick={(event) => {
                        if (!(event.target as HTMLElement).closest('button,a')) toggle(item);
                      }}
                    >
                      <td className={TD}>
                        <button
                          type="button"
                          aria-expanded={opened}
                          aria-controls={'ifc-open-' + item.id}
                          aria-label={
                            item.method + ' ' + item.path + (opened ? ' 접기' : ' 펼치기')
                          }
                          onClick={() => toggle(item)}
                          className="rounded focus-visible:outline-2 focus-visible:outline-brand-primary"
                        >
                          <MethodChip method={item.method} />
                        </button>
                      </td>
                      <td className={TD}>
                        <span className="block font-mono text-md break-all text-text-strong">
                          {item.path}
                        </span>
                        <span className="block text-sm text-text-muted">{item.title}</span>
                      </td>
                      <td className={TD}>
                        {item.pairs.length ? (
                          item.pairs.map((pair) => (
                            <span key={pair.id} className="block text-md">
                              <span className="font-mono text-sm text-text-muted">{pair.no}</span>{' '}
                              {pair.title}
                            </span>
                          ))
                        ) : (
                          <span className="font-semibold text-tone-warning-fg">짝 없음</span>
                        )}
                      </td>
                      <td className={cn(TD, 'font-mono text-sm')}>{item.perm ?? '미정'}</td>
                      <td className={cn(TD, 'hidden whitespace-nowrap tablet:table-cell')}>
                        {item.request_fields + item.response_fields ? (
                          <>
                            요청 {item.request_fields} · 응답 {item.response_fields}
                            <span className="block text-sm text-text-muted">
                              오류 {item.errors}
                            </span>
                          </>
                        ) : (
                          <span className="text-text-muted">미정</span>
                        )}
                      </td>
                      <td className={cn(TD, 'hidden whitespace-nowrap tablet:table-cell')}>
                        <StatusBadge tone={stateTone(item.state)}>{item.state}</StatusBadge>{' '}
                        <span className="font-mono text-sm">버전 {item.version}</span>
                      </td>
                    </tr>
                    {opened ? (
                      <tr id={'ifc-open-' + item.id}>
                        <td
                          colSpan={span}
                          className="border-b border-surface-divider bg-surface-bg p-0"
                        >
                          <InterfaceDetailPanel
                            projectId={projectId}
                            recordId={item.id}
                            onClose={() => update({ open: '' })}
                          />
                        </td>
                      </tr>
                    ) : null}
                  </Fragment>
                );
              })}
            </Fragment>
          ))
        )}
      </Table>
      {list.data ? (
        <Pager
          total={list.data.total}
          page={query.page}
          size={query.size}
          onPage={(page) => update({ page: page > 1 ? String(page) : '' })}
        />
      ) : null}
    </div>
  );
}

function OpsTable({
  projectId,
  query,
  update,
  canWrite,
  onEdit,
  onTrash,
}: {
  projectId: string;
  query: InterfaceListQuery;
  update: Update;
  canWrite: boolean;
  onEdit: (item: InterfaceQueryItem) => void;
  onTrash: (item: InterfaceQueryItem) => void;
}) {
  const list = useInterfaceQueries(projectId, query);
  const span = 4;
  if (list.isError && !list.data)
    return (
      <ErrorState
        error={list.error}
        title="인터페이스를 불러오지 못했습니다"
        onRetry={() => void list.refetch()}
        retrying={list.isFetching}
      />
    );
  const toggle = (item: InterfaceQueryItem) =>
    update({ open: query.open === item.id ? '' : item.id });
  return (
    <div data-design-id="PG-DSN-30:t-op">
      <Table
        label="연산 표"
        head={
          <tr>
            <th scope="col" className={TH}>
              번호
            </th>
            <th scope="col" className={TH}>
              하는 일
            </th>
            <th scope="col" className={cn(TH, 'hidden tablet:table-cell')}>
              쪽 넘김
            </th>
            <th scope="col" className={TH}>
              HTTP 경로
            </th>
          </tr>
        }
      >
        {!list.data ? (
          <LoadingRows span={span} />
        ) : list.data.items.length === 0 ? (
          <EmptyRow
            span={span}
            text={
              query.keyword || query.pair
                ? '조건에 맞는 연산이 없습니다 — 거르기를 풀어 보세요'
                : canWrite
                  ? '아직 조회 정의가 없습니다 — [조회 정의 더하기]로 만듭니다'
                  : '아직 조회 정의가 없습니다'
            }
          />
        ) : (
          list.data.items.map((item) => {
            const opened = query.open === item.id;
            return (
              <Fragment key={item.id}>
                <tr
                  className={cn(
                    'cursor-pointer',
                    opened
                      ? 'border-l-2 border-state-selected-border bg-state-selected'
                      : 'hover:bg-table-row-hover',
                  )}
                  onClick={(event) => {
                    if (!(event.target as HTMLElement).closest('button,a')) toggle(item);
                  }}
                >
                  <td className={cn(TD, 'whitespace-nowrap')}>
                    <button
                      type="button"
                      aria-expanded={opened}
                      aria-controls={'ifc-op-' + item.id}
                      aria-label={item.no + (opened ? ' 접기' : ' 펼치기')}
                      onClick={() => toggle(item)}
                      className="font-mono text-text-link underline"
                    >
                      {item.no}
                    </button>{' '}
                    <span className="rounded bg-tone-info-bg px-1.5 text-sm text-tone-info-fg">
                      조회
                    </span>
                  </td>
                  <td className={TD}>{item.title}</td>
                  <td className={cn(TD, 'hidden text-sm text-text-muted tablet:table-cell')}>
                    {item.paging ?? '해당 없음'}
                  </td>
                  <td className={TD}>
                    {item.apis.length ? (
                      item.apis.map((api) => (
                        <span key={api.id} className="flex items-center gap-2">
                          <MethodChip method={api.method} />
                          <span className="font-mono text-sm break-all">{api.path}</span>
                        </span>
                      ))
                    ) : (
                      <span className="font-semibold text-tone-warning-fg">짝 없음</span>
                    )}
                  </td>
                </tr>
                {opened ? (
                  <tr id={'ifc-op-' + item.id}>
                    <td
                      colSpan={span}
                      className="border-b border-surface-divider bg-surface-bg p-4"
                    >
                      <OperationOpen
                        item={item}
                        update={update}
                        canWrite={canWrite}
                        onEdit={() => onEdit(item)}
                        onTrash={() => onTrash(item)}
                      />
                    </td>
                  </tr>
                ) : null}
              </Fragment>
            );
          })
        )}
      </Table>
      {list.data ? (
        <Pager
          total={list.data.total}
          page={query.page}
          size={query.size}
          onPage={(page) => update({ page: page > 1 ? String(page) : '' })}
        />
      ) : null}
    </div>
  );
}

/** 연산 펼침 — 조회 목적 · 권한 범위 · 쪽 넘김 · 짝지은 경로(누르면 그 경로를 펼친 HTTP 경로 보기로) */
function OperationOpen({
  item,
  update,
  canWrite,
  onEdit,
  onTrash,
}: {
  item: InterfaceQueryItem;
  update: Update;
  canWrite: boolean;
  onEdit: () => void;
  onTrash: () => void;
}) {
  return (
    <div data-design-id="PG-DSN-30:d-op" className="grid gap-4 desktop:grid-cols-[2fr_1fr]">
      <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-2 text-md">
        {canWrite ? (
          <>
            <dt className="sr-only">할 수 있는 일</dt>
            <dd className="col-span-2 flex flex-wrap items-center gap-2">
              {item.state === '초안' ? (
                <>
                  <Button aria-label={item.no + ' 편집'} onClick={onEdit}>
                    편집
                  </Button>
                  <Button aria-label={item.no + ' 휴지통으로'} onClick={onTrash}>
                    휴지통으로
                  </Button>
                </>
              ) : (
                <span className="text-sm text-text-muted">
                  {item.state} — 변경 요청으로 고칩니다
                </span>
              )}
            </dd>
          </>
        ) : null}
        <dt className="text-text-muted">조회 목적</dt>
        <dd className="text-text-strong">{item.purpose}</dd>
        <dt className="text-text-muted">권한 범위</dt>
        <dd>{item.scope}</dd>
        <dt className="text-text-muted">쪽 넘김</dt>
        <dd>{item.paging ?? '해당 없음'}</dd>
        <dt className="text-text-muted">상태 · 버전</dt>
        <dd>
          <StatusBadge tone={stateTone(item.state)}>{item.state}</StatusBadge>{' '}
          <span className="font-mono text-sm">버전 {item.version}</span>
        </dd>
      </dl>
      <div data-design-id="PG-DSN-30:t-pair">
        <h3 className="mb-2 text-md font-bold text-text-strong">짝지은 경로 {item.apis.length}</h3>
        {item.apis.length ? (
          <ul className="flex flex-col gap-2">
            {item.apis.map((api) => (
              <li key={api.id} className="flex flex-wrap items-center gap-2">
                <MethodChip method={api.method} />
                <span className="font-mono text-sm break-all">{api.path}</span>
                <Button onClick={() => update({ view: '', q: api.path, pair: '', open: api.id })}>
                  경로 열기
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-md text-text-muted">아직 짝지은 경로가 없습니다</p>
        )}
      </div>
    </div>
  );
}

/**
 * 오류 코드 — 모아 보기(읽기)에 만들기 · 편집 · 휴지통으로 옮기기 · 복원을 더한다.
 * 쓰기는 오류 코드 쓰기 권한이 있을 때만 보이고, 승인된 적이 없는 초안만 여기서 고친다.
 */
function ErrorCodesPanel({
  projectId,
  query,
  update,
}: {
  projectId: string;
  query: InterfaceListQuery;
  update: Update;
}) {
  const canWrite = useCanWriteErrorCode(projectId);
  const list = useInterfaceErrorCodes(projectId, query.page, query.size, !query.bin);
  // 같은 코드가 이미 있는지 견줄 거리 — 쓸 수 있는 사람에게만, 앞 100개
  const all = useInterfaceErrorCodes(projectId, 1, 100, canWrite && !query.bin);
  // 옆 패널: 'new' = 더하기, 기록 ID = 편집
  const [writing, setWriting] = useState<string | null>(null);
  const [trashing, setTrashing] = useState<InterfaceErrorCodeItem | null>(null);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const span = canWrite ? 6 : 5;
  const taken = (all.data?.items ?? [])
    .filter((item) => item.id !== writing)
    .map((item) => item.code);
  if (!query.bin && list.isError && !list.data)
    return (
      <ErrorState
        error={list.error}
        title="오류 코드를 불러오지 못했습니다"
        onRetry={() => void list.refetch()}
        retrying={list.isFetching}
      />
    );
  return (
    <section aria-label="오류 코드">
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <p className="min-w-0 flex-1 basis-80 text-md text-text-muted">
          실패 응답은 모두 같은 모양(문제 응답)에 이유 코드를 담습니다 — 쓰는 경로 수는
          인터페이스마다 고른 오류 코드에서 셉니다
        </p>
        <span data-design-id="PG-COM-12:f-bin">
          <Checkbox
            label="휴지통"
            checked={query.bin}
            onChange={(event) => {
              setWriting(null);
              setTrashing(null);
              setNote(null);
              update({ bin: event.target.checked ? '1' : '' });
            }}
          />
        </span>
        {canWrite && !query.bin ? (
          <Button
            data-design-id="PG-DSN-30:b-enew"
            variant="primary"
            disabled={writing === 'new'}
            onClick={() => {
              setNote(null);
              setTrashing(null);
              setWriting('new');
            }}
          >
            오류 코드 더하기
          </Button>
        ) : null}
      </div>
      {note ? (
        <p
          role={note.ok ? 'status' : 'alert'}
          className={cn('mb-3 text-md', note.ok ? 'text-tone-success-fg' : 'text-tone-danger-fg')}
        >
          {note.text}
        </p>
      ) : null}
      {query.bin ? (
        <TrashList
          projectId={projectId}
          kind="오류 코드"
          label="휴지통의 오류 코드"
          canWrite={canWrite}
          page={query.page}
          size={query.size}
          onPage={(page) => update({ page: page > 1 ? String(page) : '' })}
        />
      ) : (
        <div className="body-split">
          <div className="split-pair">
            <div className="w-full min-w-0 flex-1" data-design-id="PG-DSN-30:t-errs">
              {trashing ? (
                <div className="mb-3">
                  {trashing.apis > 0 ? (
                    <p role="status" className="mb-2 text-md font-semibold text-text-strong">
                      이 오류 코드(<span className="font-mono">{trashing.code}</span>)를 고른 경로가{' '}
                      {trashing.apis}곳 있습니다 — 옮기면 그 경로들의 오류 코드 표에서 빠진 것으로
                      보입니다
                    </p>
                  ) : null}
                  <TrashConfirm
                    projectId={projectId}
                    targets={[
                      {
                        id: trashing.id,
                        no: trashing.no,
                        title: trashing.code,
                        version: trashing.version,
                      },
                    ]}
                    onCancel={() => setTrashing(null)}
                    onDone={(results) => {
                      setTrashing(null);
                      const summary = trashSummary(results);
                      setNote(
                        summary.failed
                          ? { ok: false, text: summary.failed }
                          : { ok: true, text: '휴지통으로 옮겼습니다 — 「휴지통」에서 복원합니다' },
                      );
                    }}
                  />
                </div>
              ) : null}
              <Table
                label="오류 코드 모아 보기"
                head={
                  <tr>
                    <th scope="col" className={TH}>
                      HTTP 상태
                    </th>
                    <th scope="col" className={TH}>
                      오류 코드
                    </th>
                    <th scope="col" className={TH}>
                      보일 메시지
                    </th>
                    <th scope="col" className={cn(TH, 'hidden tablet:table-cell')}>
                      대응
                    </th>
                    <th scope="col" className={TH}>
                      쓰는 경로 수
                    </th>
                    {canWrite ? (
                      <th scope="col" className={TH}>
                        <span className="sr-only">줄 동작</span>
                      </th>
                    ) : null}
                  </tr>
                }
              >
                {!list.data ? (
                  <LoadingRows span={span} />
                ) : list.data.items.length === 0 ? (
                  <EmptyRow
                    span={span}
                    text={
                      canWrite
                        ? '적힌 오류 코드가 없습니다 — [오류 코드 더하기]로 만들고, 인터페이스 상세의 오류 코드 표에서 고릅니다'
                        : '적힌 오류 코드가 없습니다'
                    }
                  />
                ) : (
                  list.data.items.map((item) => (
                    <tr
                      key={item.id}
                      aria-current={writing === item.id || undefined}
                      className={cn(
                        'hover:bg-table-row-hover',
                        writing === item.id && 'bg-state-selected',
                      )}
                    >
                      <td className={cn(TD, 'font-mono')}>{item.http}</td>
                      <td className={cn(TD, 'font-mono font-semibold text-text-strong')}>
                        {item.code}
                      </td>
                      <td className={TD}>{item.message}</td>
                      <td className={cn(TD, 'hidden text-text-muted tablet:table-cell')}>
                        {item.action ?? '미정'}
                      </td>
                      <td className={cn(TD, 'font-mono')}>{item.apis}</td>
                      {canWrite ? (
                        <td className={cn(TD, 'whitespace-nowrap')}>
                          {item.state === '초안' ? (
                            <span className="flex justify-end gap-2">
                              <Button
                                aria-label={item.code + ' 편집'}
                                disabled={writing === item.id}
                                onClick={() => {
                                  setNote(null);
                                  setTrashing(null);
                                  setWriting(item.id);
                                }}
                              >
                                편집
                              </Button>
                              <Button
                                aria-label={item.code + ' 휴지통으로'}
                                disabled={trashing?.id === item.id}
                                onClick={() => {
                                  setNote(null);
                                  setWriting(null);
                                  setTrashing(item);
                                }}
                              >
                                휴지통으로
                              </Button>
                            </span>
                          ) : (
                            <span className="text-sm text-text-muted">
                              {item.state} — 변경 요청으로 고칩니다
                            </span>
                          )}
                        </td>
                      ) : null}
                    </tr>
                  ))
                )}
              </Table>
              {list.data ? (
                <Pager
                  total={list.data.total}
                  page={query.page}
                  size={query.size}
                  onPage={(page) => update({ page: page > 1 ? String(page) : '' })}
                />
              ) : null}
            </div>
            {writing ? (
              <ErrorCodeWritePanel
                key={writing}
                projectId={projectId}
                recordId={writing === 'new' ? undefined : writing}
                taken={taken}
                onClose={() => setWriting(null)}
                onSaved={() => {
                  setWriting(null);
                  setNote({ ok: true, text: '저장했습니다' });
                }}
              />
            ) : null}
          </div>
        </div>
      )}
    </section>
  );
}

const EXTERNAL_COLUMNS = [
  '번호',
  '이름',
  '제공자',
  '방향',
  '방식 · 프로토콜',
  '부르는 앱',
  '한도 · 요금',
  '안 될 때의 처리',
  '넘어가는 데이터',
  '상태 · 버전',
];

/** 외부 연계 — 이 앱이 바깥 서비스를 부르는 것. 적힌 것이 없으면 표 자리에 그 사실을 적는다 */
function ExternalPanel({ count }: { count: number | undefined }) {
  return (
    <section aria-label="외부 연계" data-screen-id="PG-DSN-33">
      <h2 data-design-id="PG-DSN-33:title" className="sr-only">
        외부 연계
      </h2>
      <div data-design-id="PG-DSN-33:t-ext">
        <Table
          label="외부 연계 표"
          head={
            <tr>
              {EXTERNAL_COLUMNS.map((column) => (
                <th key={column} scope="col" className={TH}>
                  {column}
                </th>
              ))}
            </tr>
          }
        >
          {count === undefined ? (
            <LoadingRows span={EXTERNAL_COLUMNS.length} />
          ) : (
            <EmptyRow
              span={EXTERNAL_COLUMNS.length}
              text="적힌 외부 연계가 없습니다 — 메일 · 결제 · 저장소처럼 이 앱이 바깥 서비스를 부르면 여기에 한 줄씩 적힙니다"
            />
          )}
        </Table>
      </div>
    </section>
  );
}
