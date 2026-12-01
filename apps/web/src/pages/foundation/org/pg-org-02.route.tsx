import { UserDetailPage } from '../../../features/foundation/org';
import { AuditPanel } from '../../../features/overview';

/** 사용자 상세 — 감사 탭은 그 계정이 한 일과 그 계정에 한 일(발급 · 연결 · 역할 · 코드 · 구성원 고침 · 로그인) */
export default function UserDetailRoute() {
  return (
    <UserDetailPage
      auditPanel={(accountId) => (
        <AuditPanel target={{ related_account_id: accountId }} findable decisionFilter />
      )}
    />
  );
}
