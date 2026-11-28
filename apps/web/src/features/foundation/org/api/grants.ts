import {
  postOrgRoleGrants,
  postOrgRoleGrantsGrantIdRevoke,
} from '../../../../shared/api/generated/sdk.gen';

import { writeHeaders } from '../../../../shared/api/write-headers';
import { grantScope, type RoleOption } from '../model/accounts';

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
