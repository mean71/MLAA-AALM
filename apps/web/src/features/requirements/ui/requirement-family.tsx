import { useState } from 'react';
import { Link } from 'react-router';

import { useQ } from '../../../shared/api/queries.generated';
import { useProjectPermissions } from '../../../shared/api/use-project-permissions';
import { useRecord } from '../../../shared/api/use-record';
import { t } from '../../../shared/i18n/t';
import { Button } from '../../../shared/ui/base/button';
import { DataTable } from '../../../shared/ui/data-grid/data-table';
import { ErrorState } from '../../../shared/ui/state/state-panel';
import { StatusBadge } from '../../../shared/ui/base/status-badge';
import { REQUIREMENT_STATE_TONE, requirementState } from '../model/requirements';

const SIZES = [25, 50, 100] as const;

const requirementPath = (projectId: string, id: string) =>
  `/projects/${encodeURIComponent(projectId)}/requirements/${encodeURIComponent(id)}`;

/** 지금 상위 요구 — 이 요구에서 나가는 끊지 않은 「상위」 링크의 상대 */
function ParentLine({ projectId, recordId }: { projectId: string; recordId: string }) {
  const out = useQ('Q-0023-05', {
    path: { record_id: recordId },
    query: { direction: 'out', page: 1, size: 50 },
  });
  const parentId = out.data?.items?.find(
    (link) => link.kind === '상위' && !link.ended_at && link.to_id,
  )?.to_id;
  const parent = useRecord({ path: { record_id: parentId ?? '' } }, { enabled: !!parentId });
  if (out.isError && !out.data)
    return (
      <ErrorState error={out.error} onRetry={() => void out.refetch()} retrying={out.isFetching} />
    );
  if (!out.data) return <span role="status">{t('common.loading')}</span>;
  if (!parentId) return <span>{t('req.family.parent.none')}</span>;
  return (
    <Link to={requirementPath(projectId, parentId)} className="rounded-sm text-text-link underline">
      {parent.data
        ? `${parent.data.no ?? ''} ${parent.data.title ?? ''}`.trim()
        : parentId.slice(0, 8)}
    </Link>
  );
}

/**
 * 상위 · 하위 요구 — 상위 요구 한 줄과 상위 요구가 이 요구인 요구(쪽 나눔).
 * 하위 요구 만들기는 상위를 이 요구로 채운 편집 패널을 연다.
 */
export function RequirementFamily({
  projectId,
  recordId,
  everApproved,
  onNewChild,
}: {
  projectId: string;
  recordId: string;
  /** 승인된 적이 있으면 상위 바꾸기는 변경 요청으로 */
  everApproved: boolean;
  /** 주면 카드 머리에 [하위 요구 만들기] — 상세는 머리 단추로 두고 주지 않는다 */
  onNewChild?: () => void;
}) {
  const permissions = useProjectPermissions(projectId);
  const canCreate =
    permissions.data?.actions.includes(
      permissions.data.record_kind_actions?.['요구'] ?? 'P-REQ',
    ) === true;
  const [page, setPage] = useState(1);
  const [size, setSize] = useState<(typeof SIZES)[number]>(25);
  const children = useQ('Q-0023-08', {
    path: { project_id: projectId },
    query: { parent_id: recordId, sort: 'no', page, size },
  });
  return (
    <section
      aria-label={t('req.family.title')}
      data-field-id="family"
      className="rounded-card border border-surface-border bg-surface-raised p-4"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold text-text-strong">{t('req.family.title')}</h2>
        {canCreate && onNewChild ? (
          <Button onClick={onNewChild}>{t('req.family.newChild')}</Button>
        ) : null}
      </div>
      <dl className="mb-3">
        <div className="flex gap-3 py-1 text-lg">
          <dt className="w-20 shrink-0 text-text-muted">{t('req.family.parent')}</dt>
          <dd
            className="min-w-0 text-text-default"
            data-field-id="d-up"
            data-design-id="PG-REQ-03:d-up"
          >
            <ParentLine projectId={projectId} recordId={recordId} />
          </dd>
        </div>
      </dl>
      <p className="mb-3 text-md text-text-muted">
        {everApproved ? t('req.family.changeByRequest') : t('req.family.howToChange')}
      </p>
      <h3 className="mb-2 font-semibold text-text-strong">{t('req.family.children')}</h3>
      {children.isError && !children.data ? (
        <ErrorState
          error={children.error}
          onRetry={() => void children.refetch()}
          retrying={children.isFetching}
        />
      ) : (
        <div data-design-id="PG-REQ-03:t-down">
          <DataTable
            label={t('req.family.children.table')}
            columns={[
              {
                key: 'no',
                header: '번호',
                className: 'whitespace-nowrap',
                cell: (row) => (
                  <Link
                    to={requirementPath(projectId, row.id)}
                    className="rounded-sm font-mono text-text-link underline"
                  >
                    {row.no}
                  </Link>
                ),
              },
              { key: 'title', header: '이름', cell: (row) => row.title },
              {
                key: 'state',
                header: '상태',
                className: 'whitespace-nowrap',
                cell: (row) => {
                  const value = requirementState(row);
                  return <StatusBadge tone={REQUIREMENT_STATE_TONE[value]}>{value}</StatusBadge>;
                },
              },
            ]}
            rows={children.data?.items}
            rowKey={(row) => row.id}
            emptyText={t('req.family.children.empty')}
            paging={
              children.data
                ? {
                    page,
                    size,
                    total: children.data.total,
                    onPage: setPage,
                    sizes: SIZES,
                    onSize: (next) => {
                      setSize(next as (typeof SIZES)[number]);
                      setPage(1);
                    },
                  }
                : undefined
            }
          />
        </div>
      )}
    </section>
  );
}
