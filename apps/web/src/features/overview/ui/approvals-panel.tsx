import { useState } from 'react';
import { useApprovals } from '../api/approvals';
import { HttpError } from '../../../shared/api/http-error';
import { useProjectPermissions } from '../../../shared/api/use-project-permissions';
import { DataTable } from '../../../shared/ui/data-grid/data-table';
import { ErrorState, NotFoundState, StatePanel } from '../../../shared/ui/state/state-panel';
import { StatusBadge } from '../../../shared/ui/base/status-badge';
import { t } from '../../../shared/i18n/t';

/**
 * 승인 목록은 내용 보기와 별도로 승인 행위 권한을 확인한다(계약의 판정 — 승인 대상 행위를 그대로 따른다).
 * 자기가 쓴 것을 자기가 승인한 줄은 「자기 승인」으로 표시한다. 행위 · 근거 할당의 내부 ID는 보이지 않는다
 * — 행위 이름과 근거 역할을 줄 원천이 계약에 없다.
 */
export function ApprovalsPanel({ projectId, targetId }: { projectId: string; targetId: string }) {
  const permissions = useProjectPermissions(projectId);
  const allowed =
    !permissions.isError && permissions.data?.actions.includes('P-BASELINE-CHANGE') === true;
  const [page, setPage] = useState(1);
  const approvals = useApprovals(targetId, page, allowed);
  if (permissions.isError || approvals.isError) {
    const error = permissions.isError ? permissions.error : approvals.error;
    if (error instanceof HttpError && error.status === 404)
      return <NotFoundState onHome={() => window.location.assign('/')} />;
    if (error instanceof HttpError && error.status === 403) return <Blocked />;
    return (
      <ErrorState
        error={error}
        onRetry={() => void (permissions.isError ? permissions.refetch() : approvals.refetch())}
      />
    );
  }
  if (permissions.data && !allowed) return <Blocked />;
  if (!permissions.data) return <p role="status">권한을 확인하는 중</p>;
  return (
    <DataTable
      label="승인 기록 표"
      columns={[
        { key: 'method', header: '확인 방법', cell: (row) => row.method ?? '정보 없음' },
        { key: 'version', header: '대상 버전', cell: (row) => row.target_ver ?? '정보 없음' },
        {
          key: 'self',
          header: t('apr.list.self'),
          cell: (row) =>
            row.same_person ? (
              <StatusBadge tone="warning">{t('apr.list.selfYes')}</StatusBadge>
            ) : (
              <span className="text-text-muted">{t('apr.list.selfNo')}</span>
            ),
        },
      ]}
      rows={approvals.data?.items?.map((row, index) => ({ ...row, key: String(index) }))}
      rowKey={(row) => row.key}
      emptyText="승인 기록이 없습니다"
      paging={
        approvals.data
          ? { page, size: 25, total: approvals.data.total ?? 0, onPage: setPage }
          : undefined
      }
    />
  );
}
function Blocked() {
  return (
    <StatePanel
      role="alert"
      title="승인 기록을 볼 수 없습니다"
      message="승인 권한이 필요합니다 — 권한을 가진 사람에게 문의해 주세요."
    />
  );
}
