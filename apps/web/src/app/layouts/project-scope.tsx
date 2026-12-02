import { Link, Outlet, useNavigate, useParams } from 'react-router';
import { HttpError } from '../../shared/api/http-error';
import {
  canDoIn,
  isProjectArchived,
  useProjectPermissions,
} from '../../shared/api/use-project-permissions';
import { t } from '../../shared/i18n/t';
import { ErrorState, NotFoundState } from '../../shared/ui/state/state-panel';

/**
 * 권한 조회가 실패한 프로젝트는 하위 화면이나 종류 규칙으로 존재를 추측하지 않는다.
 * 보관한 프로젝트는 모든 화면 위에 「읽기만 됩니다」를 보이고, 프로젝트 설정 권한이 있으면 보관을 풀 곳으로 잇는다.
 */
export default function ProjectScope() {
  const { projectId = '' } = useParams();
  const navigate = useNavigate();
  const permissions = useProjectPermissions(projectId);
  if (permissions.isError) {
    if (permissions.error instanceof HttpError && permissions.error.status === 404)
      return <NotFoundState onHome={() => navigate('/')} />;
    return (
      <ErrorState
        error={permissions.error}
        onRetry={() => void permissions.refetch()}
        retrying={permissions.isFetching}
      />
    );
  }
  if (!permissions.data) return <p role="status">{t('common.loading')}</p>;
  return (
    <>
      {isProjectArchived(permissions.data) ? (
        <div
          role="note"
          className="mb-4 flex flex-wrap items-center gap-3 rounded-card border border-tone-warning-border bg-tone-warning-bg px-4 py-3 text-md text-tone-warning-fg"
        >
          <span>{t('project.archived.banner')}</span>
          {canDoIn(permissions.data, 'P-PROJECT') ? (
            <Link
              to={`/projects/${encodeURIComponent(projectId)}/settings`}
              className="rounded-sm font-semibold underline"
            >
              {t('project.archived.toSettings')}
            </Link>
          ) : null}
        </div>
      ) : null}
      <Outlet />
    </>
  );
}
