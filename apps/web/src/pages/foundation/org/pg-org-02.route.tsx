import { UserDetailPage } from '../../../features/foundation/org';
import { AuditPanel } from '../../../features/overview';

/** 사용자 상세 — 감사 탭은 그 계정을 대상으로 한 감사 기록 */
export default function UserDetailRoute() {
  return (
    <UserDetailPage
      auditPanel={(accountId) => <AuditPanel target={{ target_id: accountId }} findable />}
    />
  );
}
