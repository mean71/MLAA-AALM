import { useQ } from '../../../shared/api/queries.generated';

import { useState, type ReactNode } from 'react';

import { t } from '../../../shared/i18n/t';
import { SelectField } from '../../../shared/ui/base/field';
import { DataTable } from '../../../shared/ui/data-grid/data-table';
import { ErrorState } from '../../../shared/ui/state/state-panel';
import { changeFieldName, lineLookup, valueText } from '../model/change-requests';
import { useRecordNames } from '../api/record-names';
import { useRecord } from '../../../shared/api/use-record';

const KINDS = ['더함', '고침', '지움', '옮김'] as const;

/** 기록 응답의 값 묶음 — 생성기가 빈 object 형을 생략해 따로 읽는다 */
function valuesOf(record: object | undefined): Readonly<Record<string, unknown>> | undefined {
  return (record as { field_values?: Record<string, unknown> } | undefined)?.field_values;
}

/** 두 버전 비교 — 앞 · 뒤 버전을 골라 서버가 계산한 차이를 칸 · 줄마다 보인다 */
export function VersionCompare({
  recordId,
  latest,
  projectId,
  designIds,
  extra,
}: {
  recordId: string;
  latest: number;
  /** 고른 두 버전에 곁들이는 것(예: 되돌리기 단추) — 비교 줄 아래에 놓인다 */
  extra?: (from: number, to: number) => ReactNode;
  /** 값에 든 기록 ID(기능 영역)를 이름으로 바꿀 때 — 모르면 이름 대신 갈음 글 */
  projectId?: string;
  /** 쓰는 화면의 설계 항목 ID(비교 구간 · 바뀐 것 수) — 없으면 요구 상세의 것 */
  designIds?: { compare?: string; diff?: string };
}) {
  const [from, setFrom] = useState(Math.max(1, latest - 1));
  const [to, setTo] = useState(latest);
  const ready = latest > 1 && from !== to;
  const diff = useQ(
    'Q-0023-04',
    { path: { record_id: recordId }, query: { from_version: from, to_version: to } },
    { enabled: ready, retry: false },
  );
  // 줄의 칸은 줄 ID 대신 그 줄의 이름으로 — 뒤 버전에서 먼저, 지운 줄은 앞 버전에서 찾는다
  const after = useRecord(
    { path: { record_id: recordId }, query: { version: to } },
    { enabled: ready, retry: false },
  );
  const before = useRecord(
    { path: { record_id: recordId }, query: { version: from } },
    { enabled: ready, retry: false },
  );
  const lines = lineLookup(valuesOf(after.data), valuesOf(before.data));
  const names = useRecordNames(projectId);
  if (latest < 2) return <p className="text-md text-text-muted">{t('history.compare.single')}</p>;
  const versions = Array.from({ length: latest }, (_, index) => latest - index);
  const rows = (diff.data?.changes ?? []).map((change, index) => ({ ...change, key: index }));
  const counts = KINDS.map(
    (kind) => [kind, rows.filter((row) => row.kind === kind).length] as const,
  ).filter(([, n]) => n > 0);
  return (
    <section
      aria-label={t('history.compare')}
      data-design-id={designIds?.compare}
      className="mb-4 flex flex-col gap-2"
    >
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
          <span
            role="status"
            className="text-md text-text-muted"
            data-design-id={designIds?.diff ?? 'PG-REQ-03:n-diff'}
          >
            {counts.length
              ? counts.map(([kind, n]) => `${kind} ${n}`).join(' · ')
              : t('history.compare.same')}
          </span>
        ) : null}
      </div>
      {extra?.(from, to)}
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
                  changeFieldName(
                    { path: row.path ?? {}, old: row.old, new_value: row.new },
                    t,
                    lines,
                  ),
              },
              { key: 'kind', header: t('history.compare.kind'), cell: (row) => row.kind },
              {
                key: 'old',
                header: t('history.compare.old', { version: from }),
                cell: (row) => valueText(row.old, names) || t('audit.none'),
              },
              {
                key: 'new',
                header: t('history.compare.new', { version: to }),
                cell: (row) => valueText(row.new, names) || t('audit.none'),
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
