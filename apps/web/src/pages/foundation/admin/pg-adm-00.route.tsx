import { useNavigate } from 'react-router';
import { OpsEntryPage } from '../../../features/foundation/admin';
import { isServiceAdmin, useSession } from '../../../features/foundation/auth';
import { t } from '../../../shared/i18n/t';
import { useOrgPermissions } from '../../../shared/api/use-org-permissions';
import { ErrorState, NotFoundState } from '../../../shared/ui/state/state-panel';

/**
 * 서비스 관리 입구(서비스 관리 한눈에) — 서비스 관리자 계정에만 열린다. 다른 화면으로 넘기지 않고 요약을 보인다.
 * 다른 계정 종류에는 없는 주소와 같은 글을 보인다(입구가 있다는 것도 알리지 않는다).
 */
export default function OpsEntryRoute() {
  const session = useSession();
  const navigate = useNavigate();
  const serviceAdmin = isServiceAdmin(session.me);
  // 서비스 관리자 계정이면 내 유효 권한이 서비스 범위로 답한다
  const permissions = useOrgPermissions(serviceAdmin);
  if (!serviceAdmin) {
    return <NotFoundState onHome={() => navigate('/')} />;
  }
  if (permissions.isError) {
    return <ErrorState error={permissions.error} onRetry={() => void permissions.refetch()} />;
  }
  if (!permissions.data) {
    return (
      <p role="status" className="px-4 py-8 text-lg text-text-muted">
        {t('common.loading')}
      </p>
    );
  }
  return <OpsEntryPage actions={permissions.data.actions} />;
}
