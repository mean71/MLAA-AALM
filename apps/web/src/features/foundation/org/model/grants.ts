import type { GetOrgAccountsAccountIdResponse } from '../../../../shared/api/generated/types.gen';
import { shortId } from './accounts';

/** 계정 하나의 상세 */
export type AccountDetail = GetOrgAccountsAccountIdResponse;

/** 받은 역할 할당 한 줄 — 서버는 상태(유효 · 회수됨)를 함께 준다 */
export type GrantLine = AccountDetail['role_grants'][number] & { state?: string };

/** 화면 제목 — 구성원 이름, 연결이 없으면 서버가 준 표시 */
export function accountTitle(account: AccountDetail): string {
  return account.linked && account.member_name
    ? account.member_name
    : `${account.display} · ${shortId(account.id)}`;
}

export function isRevoked(grant: GrantLine): boolean {
  return grant.state === '회수됨';
}

export interface GrantFilter {
  /** 범위 종류 — 비우면 모두 */
  scopeKind: '' | '조직' | '프로젝트';
  /** 프로젝트 범위일 때 그 프로젝트 — 비우면 모두 */
  projectId: string;
  /** 상태 — 기본은 유효만(회수된 할당은 감춘다) */
  state: '유효' | '회수됨' | '';
}

export const DEFAULT_GRANT_FILTER: GrantFilter = { scopeKind: '', projectId: '', state: '유효' };

/** 보일 할당 — 고른 조건으로 거른다. 회수된 것은 기본으로 감춘다 */
export function shownGrants(account: AccountDetail, filter: GrantFilter): GrantLine[] {
  return (account.role_grants as GrantLine[]).filter(
    (grant) =>
      (filter.state === '' || (filter.state === '회수됨') === isRevoked(grant)) &&
      (filter.scopeKind === '' || grant.scope_kind === filter.scopeKind) &&
      (filter.scopeKind !== '프로젝트' ||
        filter.projectId === '' ||
        grant.scope_project_id === filter.projectId),
  );
}

/** 유효 권한의 수 — 유효한 할당마다 그 역할(지금 판)의 행위를 합해 서로 다른 행위를 센다 */
export function effectiveCounts(
  account: AccountDetail,
  roles: ReadonlyArray<{
    id: string;
    actions: ReadonlyArray<{ action_id: string }>;
    grantable_actions?: readonly string[];
  }>,
): { can: number; give: number } {
  const can = new Set<string>();
  const give = new Set<string>();
  for (const grant of account.role_grants as GrantLine[]) {
    if (isRevoked(grant)) {
      continue;
    }
    const role = roles.find((item) => item.id === grant.role_id);
    for (const action of role?.actions ?? []) {
      can.add(action.action_id);
    }
    for (const action of role?.grantable_actions ?? []) {
      give.add(action);
    }
  }
  return { can: can.size, give: give.size };
}

/** 왜 이 계정에 역할을 줄 수 없는가 — 줄 수 있으면 null */
export function grantBlockedReason(
  account: AccountDetail,
  myAccountId: string | undefined,
  /** 내 유효 권한에 권한 부여(P-GRANT)가 있는가 — 아직 모르면 null(막지 않음, 서버가 판정) */
  canGrant: boolean | null | undefined = null,
): 'no-permission' | 'self' | 'not-work-account' | 'deleted' | null {
  if (canGrant === false) {
    return 'no-permission';
  }
  if (account.retired_at) {
    return 'deleted';
  }
  if (account.id === myAccountId) {
    return 'self';
  }
  return account.kind === '작업' ? null : 'not-work-account';
}

/** 받은 조직 범위 권한 — 회수되지 않은 조직 범위 할당의 역할(권한 켜기 카드가 「받음」으로 보인다) */
export function heldOrgRoles(account: AccountDetail): Set<string> {
  return new Set(
    (account.role_grants as GrantLine[])
      .filter((grant) => grant.scope_kind === '조직' && !isRevoked(grant))
      .map((grant) => grant.role_id),
  );
}
