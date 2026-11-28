import {
  postOrgRoleGrants,
  postOrgRoleGrantsGrantIdRevoke,
  postOrgRoleGrantsGrantIdReplace,
} from '../../../../shared/api/generated/sdk.gen';
import { writeHeaders } from '../../../../shared/api/write-headers';
import { approveWithPasskey } from '../../auth';
import { grantScope, type RoleOption } from '../model/accounts';

/** 관리 입력: 키 순서가 같은 압축 JSON의 UTF-8 바이트를 SHA-256으로 묶는다. */
export async function managementDigest(
  input: Record<string, string | number | null>,
): Promise<string> {
  const canonical = JSON.stringify(
    Object.fromEntries(
      Object.keys(input)
        .sort()
        .map((key) => [key, input[key]]),
    ),
  );
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical));
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** 매번 새 승인: 입력 사본을 확인하고 그 사본 그대로 저장한다. 승인을 다음 저장에 재사용하지 않는다. */
export async function grantRole(
  subjectId: string,
  role: RoleOption,
  projectId: string | null,
  requestKey: string,
  replacingId?: string,
): Promise<void> {
  if (role.roleClass === '승인 전용')
    throw new Error('승인 전용 역할의 승인 행위를 선택할 수 없습니다');
  const scope = grantScope(role, projectId);
  const input = {
    subject_id: subjectId.toLowerCase(),
    role_id: role.id.toLowerCase(),
    role_ver: role.version,
    scope_kind: scope.scope_kind,
    scope_prj_id: scope.scope_project_id?.toLowerCase() ?? null,
  };
  const approval = await approveWithPasskey({
    target_kind: '역할 할당',
    ...(replacingId ? { target_id: replacingId } : {}),
    target_version: 1,
    ...(input.scope_prj_id ? { project_id: input.scope_prj_id } : {}),
    request_digest: await managementDigest(input),
  });
  const { subject_id, scope_prj_id, ...rest } = input;
  const body = { ...rest, ...(scope_prj_id ? { scope_prj_id } : {}), approval_id: approval.id };
  if (replacingId) {
    await postOrgRoleGrantsGrantIdReplace({
      headers: writeHeaders(requestKey),
      path: { grant_id: replacingId },
      body,
      throwOnError: true,
    });
  } else {
    await postOrgRoleGrants({
      headers: writeHeaders(requestKey),
      body: { subject_id, ...body },
      throwOnError: true,
    });
  }
}

/** 회수는 빈 중요 입력과 원래 할당에 묶어 확인한다. */
export async function revokeGrant(
  grantId: string,
  requestKey: string,
  projectId?: string,
): Promise<void> {
  const approval = await approveWithPasskey({
    target_kind: '역할 할당 회수',
    target_id: grantId,
    target_version: 1,
    ...(projectId ? { project_id: projectId } : {}),
    request_digest: await managementDigest({}),
  });
  await postOrgRoleGrantsGrantIdRevoke({
    headers: writeHeaders(requestKey),
    path: { grant_id: grantId },
    body: { approval_id: approval.id },
    throwOnError: true,
  });
}
