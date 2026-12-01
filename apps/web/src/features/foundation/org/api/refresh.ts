import { useQueryClient } from '@tanstack/react-query';
import { getApiV1MePermissionsQueryKey } from '../../../../shared/api/generated/@tanstack/react-query.gen';
import { useWriteInvalidation } from '../../../../shared/api/invalidation';

/** 사용자 관리 화면군의 쓰기 — 쓴 뒤 생성된 무효화 표대로 다시 읽는다 */
const ORG_WRITES = [
  'post_org_accounts',
  'post_org_accounts_account_id_link',
  'post_org_accounts_account_id_unlink',
  'post_org_accounts_account_id_retire',
  'put_org_members_member_id',
  'post_org_activation_codes_code_id_revoke',
  'post_org_activation_codes_code_id_resend',
  'post_org_teams',
  'put_org_teams_team_id',
  'post_org_teams_team_id_memberships',
  'post_org_team_memberships_membership_id_leave',
  'post_org_role_grants',
  'post_org_role_grants_grant_id_revoke',
  'post_org_role_grants_grant_id_replace',
] as const;

export function useAccountRefresh(accountId?: string) {
  const client = useQueryClient();
  const refresh = useWriteInvalidation(ORG_WRITES, { account_id: accountId });
  return async () => {
    await refresh();
    await client.invalidateQueries({ queryKey: getApiV1MePermissionsQueryKey() });
  };
}

/** 권한 설정의 쓰기 — 역할 만들기 · 고치기 · 보관 · 복원 뒤 역할 목록 · 계정 · 내 유효 권한을 다시 읽는다 */
const ROLE_WRITES = [
  'post_org_roles',
  'put_org_roles_role_id',
  'post_org_roles_role_id_archive',
  'post_org_roles_role_id_restore',
] as const;

export function useRoleRefresh() {
  const client = useQueryClient();
  const refresh = useWriteInvalidation(ROLE_WRITES, {});
  return async () => {
    await refresh();
    await client.invalidateQueries({ queryKey: getApiV1MePermissionsQueryKey() });
  };
}
