import { useState } from 'react';
import { useQ } from '../../../shared/api/queries.generated';
import { HttpError } from '../../../shared/api/http-error';
import { useProjectPermissions } from '../../../shared/api/use-project-permissions';
import { DataTable } from '../../../shared/ui/data-grid/data-table';
import { ErrorState, NotFoundState, StatePanel } from '../../../shared/ui/state/state-panel';

/** 승인 목록은 내용 보기와 별도로 승인 행위 권한을 확인한다. */
export function ApprovalsPanel({ projectId, targetId }: { projectId: string; targetId: string }) {
  const permissions = useProjectPermissions(projectId);
  const allowed =
    !permissions.isError && permissions.data?.actions.includes('P-BASELINE-CHANGE') === true;
  const [page, setPage] = useState(1);
  const approvals = useQ(
    'Q-0019-01',
    { query: { target_id: targetId, page, size: 25 } },
    { enabled: allowed },
  );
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
        { key: 'action', header: '행위', cell: (row) => row.action_id ?? '정보 없음' },
        { key: 'basis', header: '근거 할당', cell: (row) => row.basis_grant_id ?? '정보 없음' },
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
