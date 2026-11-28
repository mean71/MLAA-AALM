import { useQueryClient } from '@tanstack/react-query';
import { getApiV1MePermissionsQueryKey } from '../../../../shared/api/generated/@tanstack/react-query.gen';
import { useWriteInvalidation } from '../../../../shared/api/invalidation';
export function useAccountRefresh(accountId?: string) {
  const client = useQueryClient();
  const refresh = useWriteInvalidation(
    [
      'post_org_accounts',
      'post_org_accounts_account_id_link',
      'post_org_role_grants',
      'post_org_role_grants_grant_id_revoke',
      'post_org_role_grants_grant_id_replace',
    ],
    { account_id: accountId },
  );
  return async () => {
    await refresh();
    await client.invalidateQueries({ queryKey: getApiV1MePermissionsQueryKey() });
  };
}
