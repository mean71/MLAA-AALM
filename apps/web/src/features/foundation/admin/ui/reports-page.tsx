import { useEffect, useId, useRef, useState, type ReactNode } from 'react';

import { HttpError } from '../../../../shared/api/http-error';
import { problemShape } from '../../../../shared/api/problem-display';
import { useQ } from '../../../../shared/api/queries.generated';
import { t } from '../../../../shared/i18n/t';
import { formatWhen } from '../../../../shared/lib/when';
import { Button } from '../../../../shared/ui/base/button';
import { SelectField } from '../../../../shared/ui/base/select-field';
import { StatusBadge } from '../../../../shared/ui/base/status-badge';
import { Tabs } from '../../../../shared/ui/base/tabs';
import { DataTable, type Column } from '../../../../shared/ui/data-grid/data-table';
import { PageHead } from '../../../../shared/ui/page-head/page-head';
import { ErrorState, StatePanel, errorMessage } from '../../../../shared/ui/state/state-panel';
import { REPORT_KIND_LABEL } from '../../report';
import { changeReportStatus, useReportRefresh } from '../api/reports';
import {
  CHANGE_MAX,
  REPORT_SIZES,
  REPORT_STATUSES,
  REPORT_TABS,
  REPORT_TONE,
  TAB_LABEL,
  shortId,
  tabCounts,
  tabFilter,
  type Report,
  type ReportSize,
  type ReportStatus,
  type ReportTab,
} from '../model/report-handling';

/** 서버가 준 까닭 — 문제 응답의 자세한 글(없으면 제목), 연결 끊김 · 잦음은 공통 안내 */
function reasonOf(error: unknown): string {
  if (error instanceof HttpError) {
    const shape = problemShape(error);
    if (shape !== 'disconnected' && shape !== 'rate-limited' && error.status < 500) {
      return error.detail ?? error.title;
    }
  }
  return errorMessage(error);
}

/** 여러 건을 바꾼 결과의 글 — 바뀌지 않은 것이 있으면 그 수를 덧붙인다 */
export function changedText(changed: number, unchanged: number): string {
  return (
    t('ops.rep.changedMany', { changed }) +
    (unchanged > 0 ? t('ops.rep.unchangedMany', { unchanged }) : '')
  );
}

const titleOf = (row: Report) => row.title?.trim() || t('ops.rep.noTitle');

/** 줄을 펼치는 단추의 ID — 상태를 바꾼 뒤 초점을 그 줄로 돌릴 때 쓴다 */
const rowButtonId = (prefix: string, id: string) => `${prefix}-row-${id}`;
const editButtonId = (prefix: string, id: string) => `${prefix}-edit-${id}`;

/**
 * 문제 보고 처리 — 사용자가 제품 안에서 보낸 문제 보고 · 개선 의견의 접수 목록. 처리 상태 탭마다 건수를 보이고,
 * 줄을 펼쳐 보낸 글과 버전 정보를 읽고 처리 상태를 바꾼다(한 건은 줄 안에서, 여러 건은 골라서 표 위에서).
 * 보낸 글은 편집하지 않는다. 조직의 기획 내용은 나오지 않는다.
 */
export function ReportsPage() {
  const ids = useId();
  const [tab, setTab] = useState<ReportTab>('open');
  const [page, setPage] = useState(1);
  const [size, setSize] = useState<ReportSize>(50);
  const [expanded, setExpanded] = useState<readonly string[]>([]);
  const [editing, setEditing] = useState<string | null>(null);
  const [picked, setPicked] = useState<readonly string[]>([]);
  const [bulkStatus, setBulkStatus] = useState<ReportStatus>('확인 중');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  /** 다음 그림 뒤에 초점을 옮길 요소의 ID */
  const focusNext = useRef<string | null>(null);
  const noticeRef = useRef<HTMLParagraphElement>(null);
  const refresh = useReportRefresh();

  const filter = tabFilter(tab);
  const list = useQ(
    'Q-0040-01',
    { query: { page, size, ...(filter ? { filter } : {}) } },
    { retry: false },
  );
  // 탭을 옮겨 다시 읽는 동안에도 마지막으로 본 건수를 둔다
  const [counts, setCounts] = useState(list.data?.counts);
  if (list.data && list.data.counts !== counts) setCounts(list.data.counts);
  const totals = counts ? tabCounts(counts) : null;
  const rows = list.data?.items;
  const shownIds = rows?.map((row) => row.id) ?? [];
  const pickedHere = picked.filter((id) => shownIds.includes(id));

  // 그릴 때마다 본다 — 옮길 곳이 적혀 있을 때만 옮기고 지운다
  useEffect(() => {
    const id = focusNext.current;
    if (!id) return;
    focusNext.current = null;
    // 그 줄이 지금 조건에서 빠졌으면(예: 닫힘으로 바꿈) 결과 글로 간다
    (document.getElementById(id) ?? noticeRef.current)?.focus();
  });

  const moveTo = (next: { tab?: ReportTab; page?: number; size?: ReportSize }) => {
    if (next.tab !== undefined) setTab(next.tab);
    if (next.size !== undefined) setSize(next.size);
    setPage(next.page ?? 1);
    setPicked([]);
    setEditing(null);
    setNotice(null);
    setFailure(null);
  };

  const change = async (target: readonly string[], status: ReportStatus, one: string | null) => {
    setBusy(true);
    setNotice(null);
    setFailure(null);
    try {
      const result = await changeReportStatus(target, status);
      await refresh();
      focusNext.current = one ? rowButtonId(ids, one) : ids + '-notice';
      setNotice(one ? t('ops.rep.changed') : changedText(result.changed.length, result.unchanged));
      setPicked([]);
      setEditing(null);
    } catch (error) {
      setFailure(reasonOf(error));
      // 그 사이 바뀐 것이 있으면 지금 상태를 다시 읽어 보인다
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const columns: Column<Report>[] = [
    {
      key: 'pick',
      header: t('ops.rep.col.pick'),
      headerNode: (
        <input
          type="checkbox"
          className="checkbox size-4"
          data-design-id="PG-ADM-11:c-sel"
          aria-label={t('ops.rep.pickAll')}
          disabled={shownIds.length === 0}
          checked={shownIds.length > 0 && pickedHere.length === shownIds.length}
          onChange={(event) => setPicked(event.target.checked ? shownIds : [])}
        />
      ),
      cell: (row) => (
        <input
          type="checkbox"
          className="checkbox size-4"
          aria-label={t('ops.rep.pick', { title: titleOf(row) })}
          checked={picked.includes(row.id)}
          onChange={(event) =>
            setPicked(
              event.target.checked ? [...picked, row.id] : picked.filter((id) => id !== row.id),
            )
          }
        />
      ),
    },
    {
      key: 'id',
      header: t('ops.rep.col.id'),
      className: 'whitespace-nowrap',
      cell: (row) => <code className="font-mono text-md">{shortId(row.id)}</code>,
    },
    {
      key: 'kind',
      header: t('ops.rep.col.kind'),
      className: 'whitespace-nowrap',
      cell: (row) => t(REPORT_KIND_LABEL[row.kind]),
    },
    {
      key: 'title',
      header: t('ops.rep.col.title'),
      cell: (row) => {
        const open = expanded.includes(row.id);
        return (
          <button
            type="button"
            id={rowButtonId(ids, row.id)}
            aria-expanded={open}
            aria-label={t('ops.rep.expand', { title: titleOf(row) })}
            className="flex w-full items-start gap-2 rounded-sm text-left font-semibold break-words text-text-strong hover:bg-state-hover"
            onClick={() => {
              setExpanded(open ? expanded.filter((id) => id !== row.id) : [...expanded, row.id]);
              if (open && editing === row.id) setEditing(null);
            }}
          >
            <span aria-hidden="true">{open ? '▾' : '▸'}</span>
            <span className="min-w-0">{titleOf(row)}</span>
          </button>
        );
      },
    },
    {
      key: 'by',
      header: t('ops.rep.col.by'),
      className: 'whitespace-nowrap',
      cell: (row) => row.reporter_name ?? t('ops.rep.none'),
    },
    {
      key: 'at',
      header: t('ops.rep.col.at'),
      className: 'whitespace-nowrap',
      cell: (row) => formatWhen(row.sent_at),
    },
    {
      key: 'status',
      header: t('ops.rep.col.status'),
      className: 'whitespace-nowrap',
      cell: (row) => <StatusBadge tone={REPORT_TONE[row.status]}>{row.status}</StatusBadge>,
    },
  ];

  let body;
  if (list.isError && list.error instanceof HttpError && list.error.status === 403) {
    body = (
      <StatePanel
        role="alert"
        title={t('page.opsReports.title')}
        message={t('ops.rep.forbidden')}
      />
    );
  } else {
    body = (
      <div className="flex flex-col gap-4">
        <dl data-design-id="PG-ADM-11:n-open" className="flex flex-wrap gap-x-2 text-md">
          <dt className="font-semibold text-text-muted">{t('ops.rep.open')}</dt>
          <dd className="text-text-default">
            {totals
              ? t('ops.rep.open.value', {
                  total: totals.open,
                  parts: REPORT_STATUSES.slice(0, 3)
                    .map((status) => `${status} ${totals[status]}`)
                    .join(' · '),
                })
              : t('ops.rep.none')}
          </dd>
        </dl>
        <div data-design-id="PG-ADM-11:q">
          <Tabs
            label={t('ops.rep.tabs')}
            value={tab}
            onChange={(next) => moveTo({ tab: next })}
            items={REPORT_TABS.map((id) => {
              const label = TAB_LABEL[id];
              return { id, label: label ? t(label) : id, count: totals?.[id] };
            })}
          >
            <div className="flex flex-col gap-3">
              {pickedHere.length > 0 ? (
                <div
                  role="group"
                  aria-label={t('ops.rep.bulk')}
                  className="flex flex-wrap items-end gap-3 rounded-card border border-surface-border bg-surface-raised p-3"
                >
                  <span className="pb-2 text-md font-semibold text-text-strong">
                    {t('ops.rep.picked', { n: pickedHere.length })}
                  </span>
                  <div data-design-id="PG-ADM-11:f-bulk-st" className="w-40">
                    <SelectField
                      label={t('ops.rep.status')}
                      value={bulkStatus}
                      disabled={busy}
                      onChange={(event) => setBulkStatus(event.target.value as ReportStatus)}
                    >
                      {REPORT_STATUSES.map((status) => (
                        <option key={status} value={status}>
                          {status}
                        </option>
                      ))}
                    </SelectField>
                  </div>
                  <Button
                    data-design-id="PG-ADM-11:b-bulk"
                    variant="primary"
                    busy={busy}
                    busyLabel={t('ops.rep.change.busy')}
                    onClick={() => void change(pickedHere.slice(0, CHANGE_MAX), bulkStatus, null)}
                  >
                    {t('ops.rep.change')}
                  </Button>
                </div>
              ) : null}
              {/* 결과 자리는 늘 있고 글만 바뀐다 — 읽어 주는 영역 */}
              <p
                ref={noticeRef}
                id={ids + '-notice'}
                role="status"
                tabIndex={-1}
                className={notice ? 'text-tone-success-fg' : 'sr-only'}
              >
                {notice ?? ''}
              </p>
              {failure ? (
                <p role="alert" className="text-md text-tone-danger-fg">
                  {t('ops.rep.change.failed')} — {failure}
                </p>
              ) : null}
              {list.isError ? (
                <ErrorState
                  error={list.error}
                  title={t('ops.rep.loadError')}
                  onRetry={() => void list.refetch()}
                  retrying={list.isFetching}
                />
              ) : (
                <div data-design-id="PG-ADM-11:t-rep">
                  <DataTable<Report>
                    label={t('ops.rep.table')}
                    stack
                    columns={columns}
                    rows={rows}
                    rowKey={(row) => row.id}
                    emptyText={t('ops.rep.empty')}
                    expandedRow={(row) =>
                      expanded.includes(row.id) ? (
                        <ReportDetail
                          row={row}
                          editing={editing === row.id}
                          busy={busy}
                          editButtonId={editButtonId(ids, row.id)}
                          onEdit={() => {
                            setNotice(null);
                            setFailure(null);
                            setEditing(row.id);
                          }}
                          onCancel={() => {
                            focusNext.current = editButtonId(ids, row.id);
                            setEditing(null);
                          }}
                          onChange={(status) => void change([row.id], status, row.id)}
                        />
                      ) : null
                    }
                    paging={
                      list.data
                        ? {
                            page,
                            size,
                            total: list.data.total,
                            showRange: true,
                            onPage: (next) => moveTo({ page: next }),
                            sizes: REPORT_SIZES,
                            onSize: (next) => moveTo({ size: next as ReportSize }),
                          }
                        : undefined
                    }
                  />
                </div>
              )}
            </div>
          </Tabs>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-240">
      <PageHead title={t('page.opsReports.title')} titleDesignId="PG-ADM-11:title" />
      <p data-design-id="PG-ADM-11:d-bound" className="mb-4 text-md text-text-muted">
        {t('ops.rep.bound')}
      </p>
      {body}
    </div>
  );
}

// ---------------------------------------------------------------- 펼친 줄

function Value({
  label,
  designId,
  children,
}: {
  label: string;
  designId?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="text-md font-semibold text-text-muted">{label}</dt>
      <dd data-design-id={designId} className="text-lg text-text-default">
        {children}
      </dd>
    </div>
  );
}

/** 펼친 줄 — 보낸 글 그대로(줄 바꿈을 살리고 링크로 바꾸지 않는다) · 버전 정보 · 작성자와 시각 · 처리 상태 바꾸기 */
function ReportDetail({
  row,
  editing,
  busy,
  editButtonId: editId,
  onEdit,
  onCancel,
  onChange,
}: {
  row: Report;
  editing: boolean;
  busy: boolean;
  editButtonId: string;
  onEdit: () => void;
  onCancel: () => void;
  onChange: (status: ReportStatus) => void;
}) {
  const none = t('ops.rep.none');
  const versions: [string, string | undefined][] = [
    [t('ops.rep.version.service'), row.service_version],
    [t('ops.rep.version.web'), row.web_version],
    [t('ops.rep.version.browser'), row.browser],
    [t('ops.rep.version.region'), row.region],
  ];
  return (
    <div className="flex flex-col gap-4">
      <dl className="flex flex-col gap-3">
        <Value label={t('ops.rep.body')} designId="PG-ADM-11:d-body">
          <b className="block break-words text-text-strong">{row.title ?? ''}</b>
          <span className="block leading-body break-words whitespace-pre-wrap">
            {row.body ?? ''}
          </span>
        </Value>
        <Value label={t('ops.rep.version')} designId="PG-ADM-11:d-ver">
          <ul className="flex flex-col gap-1 text-md">
            {versions.map(([name, value]) => (
              <li key={name} className="break-all">
                <span className="text-text-muted">{name}</span> {value || none}
              </li>
            ))}
          </ul>
        </Value>
        <Value label={t('ops.rep.who')} designId="PG-ADM-11:d-who">
          {[row.reporter_name ?? none, formatWhen(row.sent_at)].join(' · ')}
        </Value>
      </dl>
      {editing ? (
        <StatusEditor current={row.status} busy={busy} onCancel={onCancel} onChange={onChange} />
      ) : (
        <div className="flex justify-end">
          <Button id={editId} data-design-id="PG-ADM-11:b-edit" onClick={onEdit}>
            {t('ops.rep.edit')}
          </Button>
        </div>
      )}
    </div>
  );
}

/** 줄 안의 처리 상태 바꾸기 — 열면 지금 상태가 골라져 있고, 지금 상태와 같으면 바꾸기 단추가 꺼진다 */
function StatusEditor({
  current,
  busy,
  onCancel,
  onChange,
}: {
  current: ReportStatus;
  busy: boolean;
  onCancel: () => void;
  onChange: (status: ReportStatus) => void;
}) {
  const [status, setStatus] = useState<ReportStatus>(current);
  const selectRef = useRef<HTMLSelectElement>(null);
  useEffect(() => {
    selectRef.current?.focus();
  }, []);
  return (
    <form
      noValidate
      className="flex flex-wrap items-end gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (status !== current) onChange(status);
      }}
    >
      <div data-design-id="PG-ADM-11:f-st" className="w-40">
        <SelectField
          ref={selectRef}
          label={t('ops.rep.status')}
          value={status}
          disabled={busy}
          onChange={(event) => setStatus(event.target.value as ReportStatus)}
        >
          {REPORT_STATUSES.map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </SelectField>
      </div>
      <Button
        data-design-id="PG-ADM-11:b-st"
        type="submit"
        variant="primary"
        disabled={status === current}
        busy={busy}
        busyLabel={t('ops.rep.change.busy')}
      >
        {t('ops.rep.change')}
      </Button>
      <Button data-design-id="PG-ADM-11:b-cancel" disabled={busy} onClick={onCancel}>
        {t('common.cancel')}
      </Button>
    </form>
  );
}
