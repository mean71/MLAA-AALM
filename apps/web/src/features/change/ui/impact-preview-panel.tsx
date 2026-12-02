import { Link } from 'react-router';

import { personLabel, useProjectPeople } from '../../../shared/api/use-project-people';
import { t } from '../../../shared/i18n/t';
import { Button } from '../../../shared/ui/base/button';
import { Skeleton } from '../../../shared/ui/base/skeleton';
import { StatusBadge } from '../../../shared/ui/base/status-badge';
import { DataTable, type Column } from '../../../shared/ui/data-grid/data-table';
import { ErrorState } from '../../../shared/ui/state/state-panel';
import { blockedEffect, type ImpactPreview, type ImpactPreviewItem } from '../api/impact-preview';
import { changeFieldName, kindName, pathOf } from '../model/change-requests';

/** 계산한 때 — 시:분 */
export function computedTime(preview: Pick<ImpactPreview, 'computed_at'>): string {
  return new Date(preview.computed_at).toLocaleTimeString('ko-KR', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

/** 효과가 「가리키는 링크 없음」 — 0건 글을 보인다 */
const NO_LINKS = '재확인 없음 — 가리키는 링크 없음';
const DRAFT = '재확인 없음 — 초안 대상';

function Stat({ label, value, note }: { label: string; value: number; note: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-1 rounded-lg border border-surface-border p-3">
      <span className="text-md text-text-muted">{label}</span>
      <b className="text-2xl font-bold text-text-strong">{t('imp.count', { n: value })}</b>
      <span className="text-sm text-text-subtle">{note}</span>
    </div>
  );
}

function StatSkeleton() {
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-surface-border p-3">
      <Skeleton className="h-4 w-32" />
      <Skeleton className="h-7 w-16" />
    </div>
  );
}

/** 영향 기록의 번호 — 요구면 그 기록의 추적 링크 탭으로 간다(값의 주인) */
function RecordNo({ projectId, item }: { projectId: string; item: ImpactPreviewItem }) {
  return item.kind === '요구' ? (
    <Link
      to={`/projects/${encodeURIComponent(projectId)}/requirements/${encodeURIComponent(item.record_id)}?tab=trace`}
      className="font-mono text-text-link underline"
    >
      {item.no}
    </Link>
  ) : (
    <span className="font-mono">{item.no}</span>
  );
}

/**
 * 영향과 판단 — 변경 요청을 승인(반영)하면 생길 재확인과 그 뒤 다시 볼 후보.
 * 요약 수 셋 → 계산한 때 · 다시 계산 → 효과 → 그 뒤 후보(접힘) → 계산 근거(접힘) → 줄 표(쪽 나눔).
 * 값은 서버가 열 때 계산한 것만 보인다. 받은 것부터 그린다.
 */
export function ImpactPreviewPanel({
  projectId,
  preview,
  error,
  fetching,
  onRecalc,
  onPage,
  changed,
}: {
  projectId: string;
  /** 아직 읽는 중이면 undefined */
  preview: ImpactPreview | undefined;
  error: unknown;
  fetching: boolean;
  onRecalc: () => void;
  onPage: (page: number) => void;
  /** 본 뒤 영향 범위가 바뀌었으면 앞 · 새 재확인 수 */
  changed: { from: number; to: number } | null;
}) {
  const people = useProjectPeople(projectId);
  const band = changed ? (
    <p
      role="alert"
      className="rounded-card border border-tone-warning-border bg-tone-warning-bg px-3 py-2 text-md text-tone-warning-fg"
    >
      {t('imp.changed', { from: changed.from, to: changed.to })}
    </p>
  ) : null;
  const head = <h2 className="text-xl font-bold text-text-strong">{t('imp.title')}</h2>;
  const frame =
    'mb-4 flex flex-col gap-3 rounded-card border border-surface-border bg-surface-raised p-4';

  if (!preview && error) {
    return (
      <section aria-label={t('imp.title')} className={frame}>
        {head}
        {band}
        <ErrorState error={error} title={t('imp.failed')} onRetry={onRecalc} retrying={fetching} />
      </section>
    );
  }
  if (!preview) {
    return (
      <section aria-label={t('imp.title')} className={frame}>
        {head}
        <div
          role="status"
          aria-label={t('common.loading')}
          className="grid gap-3 tablet:grid-cols-3"
        >
          <StatSkeleton />
          <StatSkeleton />
          <StatSkeleton />
        </div>
        <DataTable
          label={t('imp.table')}
          columns={[{ key: 'no', header: t('imp.col.no'), cell: () => null }]}
          rows={undefined}
          rowKey={() => ''}
          emptyText=""
        />
      </section>
    );
  }

  const many = preview.targets.length > 1;
  const causeOf = (id: string) => preview.targets.find((target) => target.record_id === id);
  const blocked = blockedEffect(preview);
  const why = blocked ?? (preview.effect === DRAFT ? t('imp.draft') : null);
  const columns: Column<ImpactPreviewItem>[] = [
    ...(many
      ? [
          {
            key: 'cause',
            header: t('imp.col.cause'),
            phone: false,
            cell: (item: ImpactPreviewItem) => (
              <span className="font-mono whitespace-nowrap">
                {t('imp.cause', { no: causeOf(item.cause_id)?.no ?? '…', v: item.cause_version })}
              </span>
            ),
          },
        ]
      : []),
    {
      key: 'kind',
      header: t('chg.tgt.kind'),
      phone: false,
      className: 'whitespace-nowrap',
      cell: (item) => item.kind,
    },
    {
      key: 'no',
      header: t('imp.col.no'),
      className: 'whitespace-nowrap',
      cell: (item) => <RecordNo projectId={projectId} item={item} />,
    },
    { key: 'title', header: t('chg.tgt.title'), cell: (item) => item.title ?? '' },
    {
      key: 'assignee',
      header: t('imp.col.assignee'),
      phone: false,
      cell: (item) =>
        item.assignee ? (
          <span className="flex flex-wrap items-center gap-1">
            {personLabel(people, item.assignee.member_id)}
            {item.assignee.inherited ? (
              <StatusBadge tone="neutral">{t('imp.inherited')}</StatusBadge>
            ) : null}
          </span>
        ) : (
          <span className="text-text-muted">{t('audit.none')}</span>
        ),
    },
    {
      key: 'via',
      header: t('imp.col.via'),
      cell: (item) =>
        item.via_field
          ? `${kindName(item.via_kind)} · ${changeFieldName({ path: pathOf(item.via_field) }, t)}`
          : kindName(item.via_kind),
    },
    {
      key: 'viaVer',
      header: t('imp.col.viaVer'),
      phone: false,
      cell: (item) => <span className="font-mono">{item.via_version}</span>,
    },
    {
      key: 'ver',
      header: t('imp.col.ver'),
      phone: false,
      cell: (item) => <span className="font-mono">{item.version}</span>,
    },
    {
      key: 'state',
      header: t('chg.col.status'),
      cell: (item) => (
        <span className="flex flex-wrap items-center gap-1">
          {item.state === '이미 열림' ? (
            <StatusBadge tone="neutral">{t('imp.state.open')}</StatusBadge>
          ) : (
            <span>{t('imp.state.new')}</span>
          )}
          {item.archived ? <StatusBadge tone="neutral">{t('imp.archived')}</StatusBadge> : null}
        </span>
      ),
    },
  ];

  return (
    <section aria-label={t('imp.title')} className={frame}>
      <div className="flex flex-wrap items-center gap-2">
        {head}
        <span className="ml-auto flex items-center gap-2 text-md text-text-muted">
          <span aria-live="polite" data-design-id="PG-CHG-02:d-asof">
            {t('imp.asof', { time: computedTime(preview) })}
          </span>
          <Button busy={fetching} busyLabel={t('common.loading')} onClick={onRecalc}>
            {t('imp.recalc')}
          </Button>
        </span>
      </div>
      {band}
      <div className="grid gap-3 tablet:grid-cols-3">
        <div className="contents" data-design-id="PG-CHG-02:n-stale">
          <Stat
            label={t('imp.new')}
            value={preview.first.records}
            note={t('imp.new.rows', { n: preview.first.rows })}
          />
        </div>
        <Stat label={t('imp.open')} value={preview.first.already_open} note={t('imp.open.note')} />
        <Stat label={t('imp.same')} value={preview.first.same_request} note={t('imp.same.note')} />
      </div>
      {why ? (
        <p className={blocked ? 'text-md text-tone-danger-fg' : 'text-md text-text-muted'}>{why}</p>
      ) : null}
      <details className="text-md">
        <summary className="cursor-pointer text-text-default">
          {t('imp.later', { n: preview.later.records })}
          {preview.later.cut_off ? (
            <span className="ml-2">
              <StatusBadge tone="neutral">{t('imp.more')}</StatusBadge>
            </span>
          ) : null}
        </summary>
        <div className="mt-2 flex flex-col gap-1 pl-4 text-text-muted">
          {preview.later.by_depth.length ? (
            <p>
              {preview.later.by_depth
                .map((row) => t('imp.later.depth', { depth: row.depth, n: row.records }))
                .join(' · ')}
            </p>
          ) : (
            <p>{t('imp.later.none')}</p>
          )}
          {preview.later.cut_off ? (
            <p>{t('imp.later.cut', { max: preview.later.max_depth })}</p>
          ) : null}
          <p className="text-sm text-text-subtle">{t('imp.later.note')}</p>
        </div>
      </details>
      <details className="text-md">
        <summary className="cursor-pointer text-text-muted">{t('imp.owner')}</summary>
        <ul className="mt-2 flex list-disc flex-col gap-1 pl-6 text-sm text-text-subtle">
          <li>{t('imp.owner.first')}</li>
          <li>{t('imp.owner.open')}</li>
          <li>{t('imp.owner.same')}</li>
          <li>{t('imp.owner.later')}</li>
          <li>{t('imp.owner.assignee')}</li>
          <li>{t('imp.owner.asof')}</li>
        </ul>
      </details>
      {preview.total === 0 ? (
        preview.effect === NO_LINKS || !why ? (
          <p className="text-md text-text-muted">{t('imp.empty')}</p>
        ) : null
      ) : (
        <DataTable
          label={t('imp.table')}
          stack
          columns={columns}
          rows={preview.items}
          rowKey={(item) =>
            [
              item.cause_id,
              item.record_id,
              item.via_kind,
              item.from_item ?? '',
              item.to_item ?? '',
            ].join('|')
          }
          emptyText={t('imp.empty')}
          paging={{
            page: preview.page,
            size: preview.size,
            total: preview.total,
            onPage,
          }}
        />
      )}
    </section>
  );
}
