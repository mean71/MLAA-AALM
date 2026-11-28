import { useWriteInvalidation } from '../../../../shared/api/invalidation';
export function useAccountRefresh(accountId?: string) {
  return useWriteInvalidation(
    [
      'post_org_accounts',
      'post_org_accounts_account_id_link',
      'post_org_role_grants',
      'post_org_role_grants_grant_id_revoke',
    ],
    { account_id: accountId },
  );
}
