import { useQ } from '../../../shared/api/queries.generated';

import { useState } from 'react';

import { t } from '../../../shared/i18n/t';
import { SelectField } from '../../../shared/ui/base/field';
import { DataTable } from '../../../shared/ui/data-grid/data-table';
import { ErrorState } from '../../../shared/ui/state/state-panel';
import { changeFieldName, valueText } from '../../change';

const KINDS = ['더함', '고침', '지움', '옮김'] as const;

/** 두 버전 비교 — 앞 · 뒤 버전을 골라 서버가 계산한 차이를 칸 · 줄마다 보인다 */
export function VersionCompare({ recordId, latest }: { recordId: string; latest: number }) {
  const [from, setFrom] = useState(Math.max(1, latest - 1));
  const [to, setTo] = useState(latest);
  const ready = latest > 1 && from !== to;
  const diff = useQ(
    'Q-0023-04',
    { path: { record_id: recordId }, query: { from_version: from, to_version: to } },
    { enabled: ready, retry: false },
  );
  if (latest < 2) return <p className="text-md text-text-muted">{t('history.compare.single')}</p>;
  const versions = Array.from({ length: latest }, (_, index) => latest - index);
  const rows = (diff.data?.changes ?? []).map((change, index) => ({ ...change, key: index }));
  const counts = KINDS.map(
    (kind) => [kind, rows.filter((row) => row.kind === kind).length] as const,
  ).filter(([, n]) => n > 0);
  return (
    <section aria-label={t('history.compare')} className="mb-4 flex flex-col gap-2">
      <h3 className="text-lg font-semibold text-text-strong">{t('history.compare')}</h3>
      <div className="flex flex-wrap items-end gap-2">
        <SelectField
          data-design-id="PG-REQ-03:a"
          label={t('history.compare.from')}
          value={String(from)}
          onChange={(event) => setFrom(Number(event.target.value))}
        >
          {versions.map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </SelectField>
        <SelectField
          data-design-id="PG-REQ-03:b"
          label={t('history.compare.to')}
          value={String(to)}
          onChange={(event) => setTo(Number(event.target.value))}
        >
          {versions.map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </SelectField>
        {diff.data ? (
          <span role="status" className="text-md text-text-muted" data-design-id="PG-REQ-03:n-diff">
            {counts.length
              ? counts.map(([kind, n]) => `${kind} ${n}`).join(' · ')
              : t('history.compare.same')}
          </span>
        ) : null}
      </div>
      {!ready ? (
        <p className="text-md text-text-muted">{t('history.compare.pick')}</p>
      ) : diff.isError && !diff.data ? (
        <ErrorState
          error={diff.error}
          onRetry={() => void diff.refetch()}
          retrying={diff.isFetching}
        />
      ) : (
        <div data-design-id="PG-REQ-03:t-diff">
          <DataTable
            label={t('history.compare.table')}
            columns={[
              {
                key: 'what',
                header: t('history.compare.what'),
                cell: (row) =>
                  changeFieldName({ path: row.path ?? {}, old: row.old, new_value: row.new }, t),
              },
              { key: 'kind', header: t('history.compare.kind'), cell: (row) => row.kind },
              {
                key: 'old',
                header: t('history.compare.old', { version: from }),
                cell: (row) => valueText(row.old) || t('audit.none'),
              },
              {
                key: 'new',
                header: t('history.compare.new', { version: to }),
                cell: (row) => valueText(row.new) || t('audit.none'),
              },
            ]}
            rows={diff.data ? rows : undefined}
            rowKey={(row) => String(row.key)}
            emptyText={t('history.compare.same')}
          />
        </div>
      )}
    </section>
  );
}
