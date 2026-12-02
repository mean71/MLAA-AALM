import { Outlet, useNavigate, useParams } from 'react-router';
import { HttpError } from '../../shared/api/http-error';
import { useProjectPermissions } from '../../shared/api/use-project-permissions';
import { t } from '../../shared/i18n/t';
import { ErrorState, NotFoundState } from '../../shared/ui/state/state-panel';

/** 권한 조회가 실패한 프로젝트는 하위 화면이나 종류 규칙으로 존재를 추측하지 않는다. */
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
  return <Outlet />;
}
