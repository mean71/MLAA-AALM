import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { useQ } from '../../../../shared/api/queries.generated';
import { formatWhen } from '../../../../shared/lib/when';
import { t, type MessageKey } from '../../../../shared/i18n/t';
import { StatusBadge, type StatusTone } from '../../../../shared/ui/base/status-badge';
import { DataTable } from '../../../../shared/ui/data-grid/data-table';
import { PageHead } from '../../../../shared/ui/page-head/page-head';
import { ErrorState, StatePanel } from '../../../../shared/ui/state/state-panel';
import { OPS_CONTROLS_PATH, SUMMARY_ACTION, entrySummary, type EntrySummary } from '../model/entry';
import { count } from '../model/gate';
import { plannedOpsScreens, type PlannedGroup } from '../model/planned';

const DOOR_TONE: Record<string, StatusTone> = {
  열림: 'success',
  초대만: 'warning',
  닫힘: 'neutral',
};

/**
 * 서비스 관리 한눈에 — 서비스 관리 입구의 본문. 가입 문 · 오늘 가입 · 오늘 보낸 인증번호 · 최근 운영 사건을 보이고,
 * 값을 바꾸는 곳(운영 제어 · 가입 초대)으로 가는 길을 둔다. 다른 화면으로 넘기지 않는다.
 * 볼 권한이 없는 값은 싣지 않는다. 조직의 것은 아무것도 싣지 않는다. 준비 중인 화면은 이름만 보인다(링크 · 날짜 약속 없음).
 */
export function OpsEntryPage({
  actions,
  planned = plannedOpsScreens(),
}: {
  actions: readonly string[];
  planned?: PlannedGroup[];
}) {
  return (
    <div className="mx-auto w-full max-w-240">
      <PageHead title={t('page.ops.title')} />
      {actions.includes(SUMMARY_ACTION) ? (
        <Summary />
      ) : actions.length === 0 ? (
        <StatePanel
          role="status"
          title={t('ops.entry.empty.title')}
          message={t('ops.entry.empty.message')}
        />
      ) : (
        <p role="status" className="text-lg text-text-muted">
          {t('ops.entry.noSummary')}
        </p>
      )}
      {planned.length > 0 ? (
        <section
          data-design-id="PG-ADM-00:d-ready"
          aria-labelledby="ops-planned"
          className="mt-8 pb-8"
        >
          <h2 id="ops-planned" className="mb-3 text-xl font-bold text-text-strong">
            {t('ops.entry.planned.title')}
          </h2>
          <dl className="flex flex-col gap-3">
            {planned.map((group) => (
              <div key={group.name}>
                <dt className="text-md font-bold text-text-muted">{group.name}</dt>
                <dd className="mt-1">
                  <ul className="flex flex-col gap-1 text-lg text-text-default">
                    {group.titles.map((title) => (
                      <li key={title} className="break-words">
                        {title}
                      </li>
                    ))}
                  </ul>
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ) : null}
    </div>
  );
}

/** 가입 문 조회 한 번으로 채우는 요약 — 값의 주인은 운영 제어 · 가입 초대 */
function Summary() {
  const query = useQ('Q-0040-04', {});
  if (query.isError) {
    return (
      <ErrorState
        error={query.error}
        title={t('ops.entry.loadError')}
        onRetry={() => void query.refetch()}
        retrying={query.isFetching}
      />
    );
  }
  if (!query.data) {
    return (
      <p role="status" className="text-lg text-text-muted">
        {t('common.loading')}
      </p>
    );
  }
  const summary = entrySummary(query.data);
  return (
    <div className="flex flex-col gap-6">
      <dl className="grid gap-4 tablet:grid-cols-3">
        <Card label={t('ops.entry.gate')}>
          <span data-design-id="PG-ADM-00:d-gate" className="flex flex-col gap-1">
            <span>
              <StatusBadge tone={DOOR_TONE[summary.gate] ?? 'neutral'}>{summary.gate}</StatusBadge>
            </span>
            <span className="text-md text-text-default">
              {summary.gateToday
                ? t('ops.entry.gate.today', { value: summary.gateToday })
                : t(`ops.gate.door.meaning.${summary.gate}` as MessageKey)}
            </span>
          </span>
        </Card>
        <Card label={t('ops.gate.today.signup')}>
          <Daily designId="PG-ADM-00:n-signup" value={summary.signup} />
        </Card>
        <Card label={t('ops.gate.today.code')}>
          <Daily designId="PG-ADM-00:n-code" value={summary.code} />
        </Card>
      </dl>
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Link
          data-design-id="PG-ADM-00:l-ctl"
          to={OPS_CONTROLS_PATH}
          className="text-lg font-semibold text-text-link hover:underline"
        >
          {t('ops.entry.toControls')}
        </Link>
      </p>
      <Recent rows={summary.recent} />
    </div>
  );
}

function Card({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2 rounded-card border border-surface-border bg-surface-raised p-4">
      <dt className="text-md font-semibold text-text-muted">{label}</dt>
      <dd className="flex flex-col gap-1">
        {children}
        <span className="text-sm text-text-subtle">{t('ops.entry.owner')}</span>
      </dd>
    </div>
  );
}

function Daily({ designId, value }: { designId: string; value: EntrySummary['signup'] }) {
  return (
    <span
      data-design-id={designId}
      className="flex flex-wrap items-center gap-2 text-xl font-bold text-text-strong"
    >
      <span>
        {t('ops.gate.today.value', { today: count(value.today), limit: value.limit || '-' })}
      </span>
      {value.reached ? (
        <StatusBadge tone="danger">{t('ops.gate.today.reached')}</StatusBadge>
      ) : null}
    </span>
  );
}

function Recent({ rows }: { rows: EntrySummary['recent'] }) {
  type Row = EntrySummary['recent'][number];
  return (
    <section aria-labelledby="ops-recent" className="flex flex-col gap-2">
      <h2 id="ops-recent" className="text-xl font-bold text-text-strong">
        {t('ops.entry.recent')}
      </h2>
      <p className="text-md text-text-muted">{t('ops.entry.recent.note')}</p>
      <div data-design-id="PG-ADM-00:t-recent">
        <DataTable<Row>
          label={t('ops.entry.recent')}
          stack
          rows={rows}
          rowKey={(row) => row.id}
          emptyText={t('ops.gate.last.empty')}
          columns={[
            {
              key: 'at',
              header: t('ops.gate.last.col.at'),
              cell: (row) => formatWhen(row.at),
            },
            { key: 'target', header: t('ops.gate.last.col.target'), cell: (row) => row.control },
            {
              key: 'change',
              header: t('ops.gate.last.col.change'),
              cell: (row) => `${row.previous ?? '-'} → ${row.value}`,
            },
            {
              key: 'reason',
              header: t('ops.gate.last.col.reason'),
              cell: (row) => <span className="break-words">{row.reason ?? ''}</span>,
            },
            {
              key: 'by',
              header: t('ops.gate.last.col.by'),
              cell: (row) => row.changed_by ?? t('ops.gate.last.service'),
            },
          ]}
        />
      </div>
    </section>
  );
}
