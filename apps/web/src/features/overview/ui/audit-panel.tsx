import { useQ } from '../../../shared/api/queries.generated';

import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';

import type {
  GetAuditLogsData,
  GetAuditLogsResponse,
} from '../../../shared/api/generated/types.gen';
import { HttpError } from '../../../shared/api/http-error';
import { personLabel } from '../../../shared/api/use-project-people';
import { t } from '../../../shared/i18n/t';
import { Button } from '../../../shared/ui/base/button';
import { StatusBadge } from '../../../shared/ui/base/status-badge';
import { DataTable, type Column } from '../../../shared/ui/data-grid/data-table';
import { ErrorState } from '../../../shared/ui/state/state-panel';

export type AuditRow = NonNullable<GetAuditLogsResponse['items']>[number] & { key: string };
export type AuditTarget = Pick<NonNullable<GetAuditLogsData['query']>, 'target_id' | 'target_kind'>;
/** 감사 보기 — 표: 칸을 견줘 읽는다 / 줄: 한 일을 문장 한 줄로 훑고 펴서 나머지 칸을 본다 */
export type AuditView = 'table' | 'feed';
const SIZES = [25, 50, 100] as const;

function when(row: AuditRow): string {
  return row.at
    ? new Date(row.at).toLocaleString('ko-KR', { dateStyle: 'short', timeStyle: 'short' })
    : t('audit.none');
}

function decision(row: AuditRow): ReactNode {
  if (!row.decision) return t('audit.none');
  const tone =
    row.decision === '거부' ? 'danger' : row.decision === '버전 불일치' ? 'warning' : 'neutral';
  return <StatusBadge tone={tone}>{row.decision}</StatusBadge>;
}

function version(row: AuditRow): string {
  return row.from_ver == null && row.to_ver == null
    ? t('audit.none')
    : t('audit.transition', { from: row.from_ver ?? '—', to: row.to_ver ?? '—' });
}

/** 감사 기록 — 대상 하나로 좁히거나(기록 · 계정 · 프로젝트) 조직 전체를 본다. 서버는 대상 조건과 쪽만 받는다 */
export function AuditPanel({
  target,
  view = 'table',
  names = new Map(),
  projectId,
  onOnlyTarget,
  expanded,
}: {
  target: AuditTarget;
  view?: AuditView;
  /** 계정 ID → 표시 이름 */
  names?: ReadonlyMap<string, string>;
  /** 프로젝트 안이면 대상이 요구일 때 그 상세로 잇는다 */
  projectId?: string;
  /** 「이 대상의 기록만」 — 주면 줄마다 단추를 둔다 */
  onOnlyTarget?: (target: AuditTarget) => void;
  /** 줄 보기에서 펼친 줄 아래에 더 보일 것(승인에 묶인 것 등) */
  expanded?: (row: AuditRow) => ReactNode;
}) {
  const [page, setPage] = useState(1);
  const [size, setSize] = useState<number>(50);
  const [open, setOpen] = useState<string | null>(null);
  const audits = useQ('Q-0019-09', {
    query: { ...target, page, size: size as 25 | 50 | 100 },
  });
  if (
    audits.isError &&
    audits.error instanceof HttpError &&
    (audits.error.status === 403 || audits.error.status === 404)
  ) {
    return (
      <p role="alert" className="text-tone-danger-fg">
        {t('audit.forbidden')}
      </p>
    );
  }
  const who = (row: AuditRow) => (
    <span>
      {personLabel(names, row.acc_id)}
      {row.conn_id ? (
        <span className="ml-1">
          <StatusBadge tone="info">{t('audit.agent')}</StatusBadge>
        </span>
      ) : null}
    </span>
  );
  const targetCell = (row: AuditRow) => {
    if (!row.target_id) return <span className="text-text-muted">{t('audit.none')}</span>;
    const label = `${row.target_kind ?? t('audit.kindUnknown')} · ${row.target_id.slice(0, 8)}`;
    return projectId && row.target_kind === '요구' ? (
      <Link
        to={`/projects/${encodeURIComponent(projectId)}/requirements/${encodeURIComponent(row.target_id)}`}
        className="text-text-link underline"
      >
        {label}
      </Link>
    ) : (
      <span>{label}</span>
    );
  };
  const only = (row: AuditRow) =>
    onOnlyTarget && row.target_id && row.target_id !== target.target_id ? (
      <Button
        variant="text"
        onClick={() =>
          onOnlyTarget({
            target_id: row.target_id,
            target_kind: row.target_kind as AuditTarget['target_kind'],
          })
        }
      >
        {t('audit.onlyTarget')}
      </Button>
    ) : null;
  const tableColumns: readonly Column<AuditRow>[] = [
    {
      key: 'at',
      header: t('audit.at'),
      cell: (row) => <span className="whitespace-nowrap">{when(row)}</span>,
    },
    { key: 'actor', header: t('audit.actor'), cell: who },
    { key: 'action', header: t('audit.action'), cell: (row) => row.action_id ?? t('audit.none') },
    { key: 'target', header: t('audit.target'), cell: targetCell },
    { key: 'version', header: t('audit.version'), cell: version },
    { key: 'basis', header: t('audit.basis'), cell: (row) => row.basis ?? t('audit.none') },
    { key: 'origin', header: t('audit.origin'), cell: (row) => row.origin ?? t('audit.none') },
    { key: 'decision', header: t('audit.decision'), cell: decision },
    ...(onOnlyTarget ? [{ key: 'only', header: '', cell: only }] : []),
  ];
  const feedColumns: readonly Column<AuditRow>[] = [
    {
      key: 'expand',
      header: '',
      cell: (row) => (
        <button
          type="button"
          aria-expanded={open === row.key}
          aria-label={t(open === row.key ? 'audit.collapse' : 'audit.expand')}
          className="rounded-sm px-1 text-text-muted hover:bg-state-hover"
          onClick={() => setOpen(open === row.key ? null : row.key)}
        >
          {open === row.key ? '▾' : '▸'}
        </button>
      ),
    },
    {
      key: 'at',
      header: t('audit.at'),
      cell: (row) => <span className="whitespace-nowrap">{when(row)}</span>,
    },
    {
      key: 'line',
      header: t('audit.line'),
      cell: (row) => (
        <span className="flex flex-wrap items-center gap-2">
          {who(row)}
          <span>{row.action_id ?? t('audit.none')}</span>
          {targetCell(row)}
          {row.decision && row.decision !== '허용' ? decision(row) : null}
        </span>
      ),
    },
    ...(onOnlyTarget ? [{ key: 'only', header: '', cell: only }] : []),
  ];
  return (
    <div className="flex flex-col gap-3">
      {audits.isError ? (
        <ErrorState
          error={audits.error}
          title={t('audit.failed')}
          onRetry={() => void audits.refetch()}
          retrying={audits.isFetching}
        />
      ) : null}
      {!audits.isError || audits.data ? (
        <DataTable
          label={t(view === 'feed' ? 'audit.feed' : 'audit.table')}
          columns={view === 'feed' ? feedColumns : tableColumns}
          rows={
            audits.data
              ? (audits.data.items ?? []).map((row, index) => ({
                  ...row,
                  key: `${page}-${index}`,
                }))
              : undefined
          }
          rowKey={(row) => row.key}
          emptyText={t('audit.empty')}
          onRowClick={
            view === 'feed' ? (row) => setOpen(open === row.key ? null : row.key) : undefined
          }
          selectedKey={view === 'feed' ? (open ?? undefined) : undefined}
          expandedRow={
            view === 'feed'
              ? (row) =>
                  open === row.key ? (
                    <div className="flex flex-col gap-2">
                      <dl className="grid gap-x-4 gap-y-1 text-md tablet:grid-cols-[max-content_1fr]">
                        <dt className="text-text-muted">{t('audit.version')}</dt>
                        <dd>{version(row)}</dd>
                        <dt className="text-text-muted">{t('audit.basis')}</dt>
                        <dd>{row.basis ?? t('audit.none')}</dd>
                        <dt className="text-text-muted">{t('audit.origin')}</dt>
                        <dd>{row.origin ?? t('audit.none')}</dd>
                        <dt className="text-text-muted">{t('audit.decision')}</dt>
                        <dd>{decision(row)}</dd>
                      </dl>
                      {expanded?.(row)}
                    </div>
                  ) : null
              : undefined
          }
          paging={
            audits.data
              ? {
                  page,
                  size,
                  total: audits.data.total ?? 0,
                  onPage: (next) => {
                    setPage(next);
                    setOpen(null);
                  },
                  sizes: SIZES,
                  onSize: (next) => {
                    setSize(next);
                    setPage(1);
                    setOpen(null);
                  },
                }
              : undefined
          }
        />
      ) : null}
    </div>
  );
}

/** 감사 기록 수 — 머리 제목에 쓴다(같은 조건의 조회를 함께 쓴다) */
export function useAuditTotal(target: AuditTarget): number | undefined {
  const audits = useQ('Q-0019-09', { query: { ...target, page: 1, size: 50 } });
  return audits.data?.total;
}
