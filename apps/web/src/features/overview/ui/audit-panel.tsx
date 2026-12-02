import { useQ } from '../../../shared/api/queries.generated';

import { useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router';

import type {
  GetAuditLogsData,
  GetAuditLogsResponse,
} from '../../../shared/api/generated/types.gen';
import { HttpError } from '../../../shared/api/http-error';
import { actionLabel, useActionNames } from '../../../shared/api/use-action-names';
import { personLabel } from '../../../shared/api/use-project-people';
import { t } from '../../../shared/i18n/t';
import { Button } from '../../../shared/ui/base/button';
import { SelectField, TextField } from '../../../shared/ui/base/field';
import { StatusBadge } from '../../../shared/ui/base/status-badge';
import { DataTable, type Column } from '../../../shared/ui/data-grid/data-table';
import { ErrorState } from '../../../shared/ui/state/state-panel';
import type { TargetLabel } from '../api/audit-targets';

export type AuditRow = NonNullable<GetAuditLogsResponse['items']>[number] & { key: string };
export type AuditTarget = Pick<
  NonNullable<GetAuditLogsData['query']>,
  'target_id' | 'target_kind' | 'related_account_id' | 'project_id'
>;
/** 감사 보기 — 표: 칸을 견줘 읽는다 / 줄: 한 일을 문장 한 줄로 훑고 펴서 나머지 칸을 본다 */
export type AuditView = 'table' | 'feed';
const SIZES = [25, 50, 100] as const;
/** 정렬 — 서버가 받는 열만. 비우면 서버의 기본(최근 것부터) */
const SORTS = [
  ['', 'audit.sort.recent'],
  ['at', 'audit.sort.oldest'],
  ['action_id', 'audit.sort.action'],
  ['decision', 'audit.sort.decision'],
  ['origin', 'audit.sort.origin'],
] as const;
type AuditSort = (typeof SORTS)[number][0];
/** 판정 거르기 — 서버가 받는 값 */
const DECISIONS = ['허용', '거부', '버전 불일치'] as const;
type AuditDecision = (typeof DECISIONS)[number];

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

/** 감사 기록 — 대상 하나로 좁히거나(기록 · 프로젝트), 계정 하나에 관련된 것(그 계정이 한 일 · 그 계정에 한 일)만 보거나, 조직 전체를 본다 */
export function AuditPanel({
  target,
  view = 'table',
  names = new Map(),
  projectId,
  onOnlyTarget,
  expanded,
  findable = false,
  decisionFilter = false,
  accountLinks = false,
  designIds,
  targetLabel,
}: {
  /** 화면 설계 항목 ID — 찾기 영역 · 표에 단다 */
  designIds?: { find?: string; table?: string };
  target: AuditTarget;
  /** 판정(허용 · 거부 · 버전 불일치)으로 거른다 */
  decisionFilter?: boolean;
  /** 대상이 이 조직의 계정이면(이름 표에 있으면) 사용자 상세로 잇는다 — 조직 감사 */
  accountLinks?: boolean;
  /** 찾기 · 정렬을 둔다 — 서버가 받는 조건(글자 찾기 · 정렬)만 */
  findable?: boolean;
  view?: AuditView;
  /** 계정 ID → 표시 이름 */
  names?: ReadonlyMap<string, string>;
  /** 프로젝트 안이면 대상이 요구일 때 그 상세로 잇는다 */
  projectId?: string;
  /** 「이 대상의 기록만」 — 주면 줄마다 단추를 둔다 */
  onOnlyTarget?: (target: AuditTarget) => void;
  /** 줄 보기에서 펼친 줄 아래에 더 보일 것(승인에 묶인 것 등) */
  expanded?: (row: AuditRow) => ReactNode;
  /** 대상의 사람이 읽는 표시(번호 · 제목)와 가는 곳 — 모르면 종류만 보인다 */
  targetLabel?: (row: AuditRow) => TargetLabel | undefined;
}) {
  const [page, setPage] = useState(1);
  const [size, setSize] = useState<number>(50);
  const [open, setOpen] = useState<string | null>(null);
  const [typed, setTyped] = useState('');
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<AuditSort>('');
  const [decided, setDecided] = useState<AuditDecision | ''>('');
  // 행위는 세부 권한 사전의 이름으로 보인다(ID는 보이지 않음)
  const actionNames = useActionNames();
  const action = (row: AuditRow) => actionLabel(actionNames, row.action_id, t('audit.none'));
  const audits = useQ('Q-0019-09', {
    query: {
      ...target,
      page,
      size: size as 25 | 50 | 100,
      ...(q ? { q } : {}),
      ...(sort ? { sort } : {}),
      ...(decided ? { decision: decided } : {}),
    },
  });
  const onFind = (event: FormEvent) => {
    event.preventDefault();
    setQ(typed.trim());
    setPage(1);
    setOpen(null);
  };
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
    const account = accountLinks && !row.target_kind ? names.get(row.target_id) : undefined;
    if (account !== undefined)
      return (
        <Link
          to={`/org/users/${encodeURIComponent(row.target_id)}`}
          className="text-text-link underline"
        >
          {t('audit.targetAccount', { name: account })}
        </Link>
      );
    // 화면에 내부 ID를 내지 않는다 — 사람이 읽는 표시(번호 · 제목)를 모르면 종류만
    const known = targetLabel?.(row);
    const label = known?.text ?? row.target_kind ?? t('audit.kindUnknown');
    const to =
      known?.to ??
      (projectId && row.target_kind === '요구' && !known?.gone
        ? `/projects/${encodeURIComponent(projectId)}/requirements/${encodeURIComponent(row.target_id)}`
        : undefined);
    return to ? (
      <Link to={to} className="text-text-link underline">
        {label}
      </Link>
    ) : (
      <span>{label}</span>
    );
  };
  const only = (row: AuditRow) =>
    onOnlyTarget &&
    row.target_id &&
    row.target_id !== target.target_id &&
    row.target_id !== target.project_id ? (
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
    { key: 'action', header: t('audit.action'), cell: action },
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
          <span>{action(row)}</span>
          {targetCell(row)}
          {row.decision && row.decision !== '허용' ? decision(row) : null}
        </span>
      ),
    },
    ...(onOnlyTarget ? [{ key: 'only', header: '', cell: only }] : []),
  ];
  return (
    <div className="flex flex-col gap-3">
      {findable || decisionFilter ? (
        <form
          role="search"
          data-design-id={designIds?.find}
          aria-label={t('audit.find')}
          className="flex flex-wrap items-end gap-3"
          onSubmit={onFind}
        >
          {findable ? (
            <>
              <TextField
                label={t('audit.find.q')}
                type="search"
                maxLength={200}
                value={typed}
                onChange={(event) => setTyped(event.target.value)}
              />
              <Button type="submit">{t('audit.find.submit')}</Button>
            </>
          ) : null}
          {decisionFilter ? (
            <SelectField
              label={t('audit.decision')}
              value={decided}
              onChange={(event) => {
                setDecided(DECISIONS.find((value) => value === event.target.value) ?? '');
                setPage(1);
                setOpen(null);
              }}
            >
              <option value="">{t('audit.decision.all')}</option>
              {DECISIONS.map((value) => (
                <option key={value}>{value}</option>
              ))}
            </SelectField>
          ) : null}
          <SelectField
            label={t('audit.sort')}
            value={sort}
            onChange={(event) => {
              setSort(SORTS.find(([value]) => value === event.target.value)?.[0] ?? '');
              setPage(1);
              setOpen(null);
            }}
          >
            {SORTS.map(([value, label]) => (
              <option key={value} value={value}>
                {t(label)}
              </option>
            ))}
          </SelectField>
        </form>
      ) : null}
      {audits.isError ? (
        <ErrorState
          error={audits.error}
          title={t('audit.failed')}
          onRetry={() => void audits.refetch()}
          retrying={audits.isFetching}
        />
      ) : null}
      {!audits.isError || audits.data ? (
        <div data-design-id={designIds?.table}>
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
        </div>
      ) : null}
    </div>
  );
}

/** 감사 기록 수 — 머리 제목에 쓴다(같은 조건의 조회를 함께 쓴다) */
export function useAuditTotal(target: AuditTarget): number | undefined {
  const audits = useQ('Q-0019-09', { query: { ...target, page: 1, size: 50 } });
  return audits.data?.total;
}
