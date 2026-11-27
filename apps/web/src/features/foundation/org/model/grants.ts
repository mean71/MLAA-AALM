import {
  postOrgRoleGrants,
  postOrgRoleGrantsGrantIdRevoke,
} from '../../../../shared/api/generated/sdk.gen';
import type { GetOrgAccountsAccountIdResponse } from '../../../../shared/api/generated/types.gen';
import { writeHeaders } from '../../../../shared/api/write-headers';
import { grantScope, type RoleOption } from './accounts';

/** 계정 하나의 상세 */
export type AccountDetail = GetOrgAccountsAccountIdResponse;

/** 받은 역할 할당 한 줄 — 서버는 상태(유효 · 회수됨)를 함께 준다 */
export type GrantLine = AccountDetail['role_grants'][number] & { state?: string };

export type AccountState = 'deleted' | 'unlinked' | 'active' | 'pending';

/** 계정 상태 — 삭제됨 › 연결 없음 › 활성(이메일 인증됨) › 확인 대기 */
export function accountState(account: AccountDetail): AccountState {
  if (account.retired_at) {
    return 'deleted';
  }
  if (!account.linked) {
    return 'unlinked';
  }
  return account.email_state === '인증됨' ? 'active' : 'pending';
}

/** 화면 제목 — 구성원 이름, 연결이 없으면 서버가 준 표시 */
export function accountTitle(account: AccountDetail): string {
  return account.linked && account.member_name ? account.member_name : account.display;
}

export function isRevoked(grant: GrantLine): boolean {
  return grant.state === '회수됨';
}

/** 보일 할당 — 회수된 것은 기본으로 감춘다 */
export function shownGrants(account: AccountDetail, withRevoked: boolean): GrantLine[] {
  const grants = account.role_grants as GrantLine[];
  return withRevoked ? grants : grants.filter((grant) => !isRevoked(grant));
}

/** 왜 이 계정에 역할을 줄 수 없는가 — 줄 수 있으면 null */
export function grantBlockedReason(
  account: AccountDetail,
  myAccountId: string | undefined,
): 'self' | 'not-work-account' | 'deleted' | null {
  if (account.retired_at) {
    return 'deleted';
  }
  if (account.id === myAccountId) {
    return 'self';
  }
  return account.kind === '작업' ? null : 'not-work-account';
}

/** 역할 주기 — 범위 종류는 역할에서 오고, 프로젝트 범위면 고른 프로젝트가 함께 간다 */
export async function grantRole(
  subjectId: string,
  role: RoleOption,
  projectId: string | null,
  requestKey: string,
): Promise<void> {
  const scope = grantScope(role, projectId);
  await postOrgRoleGrants({
    headers: writeHeaders(requestKey),
    body: {
      subject_id: subjectId,
      role_id: role.id,
      role_ver: role.version,
      scope_kind: scope.scope_kind,
      ...(scope.scope_project_id ? { scope_prj_id: scope.scope_project_id } : {}),
    },
    throwOnError: true,
  });
}

/** 회수 — 할당을 지우지 않고 회수 기록을 더한다. 다음 판정부터 효력이 없다 */
export async function revokeGrant(grantId: string, requestKey: string): Promise<void> {
  await postOrgRoleGrantsGrantIdRevoke({
    headers: writeHeaders(requestKey),
    path: { grant_id: grantId },
    body: {},
    throwOnError: true,
  });
}
