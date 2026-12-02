import { useQuery } from '@tanstack/react-query';

import {
  getActionsOptions,
  getOrgRolesOptions,
} from '../../../../shared/api/generated/@tanstack/react-query.gen';
import {
  postOrgRoles,
  postOrgRolesImpactPreview,
  postOrgRolesRoleIdArchive,
  postOrgRolesRoleIdRestore,
  putOrgRolesRoleId,
} from '../../../../shared/api/generated/sdk.gen';
import type { PostOrgRolesImpactPreviewResponse } from '../../../../shared/api/generated/types.gen';
import { writeHeaders } from '../../../../shared/api/write-headers';
import { approveWithPasskey } from '../../auth';

export type RolePreview = PostOrgRolesImpactPreviewResponse;

/** 행위 사전 — 제품 기준 자료라 화면을 여는 동안 한 번 읽고 다시 읽지 않는다 */
export function useActionCatalog() {
  return useQuery({
    ...getActionsOptions({ query: { assignable: true } }),
    staleTime: Infinity,
    retry: false,
  });
}

/** 역할 목록 — 보관한 역할은 「보관한 역할 보기」를 켰을 때만 함께 읽는다 */
export function useRoleList(includeArchived: boolean) {
  return useQuery({
    ...getOrgRolesOptions({ query: includeArchived ? { include_archived: true } : {} }),
    retry: false,
  });
}

/** 저장할 역할 내용 — 세부 권한은 정렬해서 보낸다(승인 입력 지문과 같은 차례) */
export interface RoleDraft {
  roleId: string | null;
  baseVersion: number | null;
  name: string;
  roleClass: '일반' | '승인 전용';
  scopeKind: '조직' | '프로젝트';
  allowed: readonly string[];
  grantable: readonly string[];
}

const sorted = (values: readonly string[]) => [...values].sort();

/**
 * 「권한 역할」 승인 입력의 지문 — 키 차례의 압축 JSON을 UTF-8로 SHA-256. 서버가 같은 입력으로 다시 계산해 대조한다.
 * 받은 사람이 있는 역할을 고치면 저장 전 확인의 영향 지문이 함께 묶인다.
 */
export async function roleDigest(draft: RoleDraft, impactFingerprint: string | null) {
  const input: Record<string, unknown> = {
    allowed_actions: sorted(draft.allowed),
    base_version: draft.baseVersion,
    grantable_actions: sorted(draft.grantable),
    impact_fingerprint: impactFingerprint,
    name: draft.name.trim(),
    role_class: draft.roleClass,
    role_id: draft.roleId,
    scope_kind: draft.scopeKind,
  };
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

/** 저장 전 확인 — 서버가 받은 사람 · 바뀌는 일 · 넘치는 할당을 한 번 계산한다(저장하지 않음) */
export async function previewRole(draft: RoleDraft, page = 1): Promise<RolePreview> {
  const response = await postOrgRolesImpactPreview({
    headers: writeHeaders(),
    body: {
      ...(draft.roleId ? { role_id: draft.roleId } : {}),
      ...(draft.baseVersion ? { base_version: draft.baseVersion } : {}),
      name: draft.name.trim(),
      role_class: draft.roleClass,
      scope_kind: draft.scopeKind,
      allowed_actions: sorted(draft.allowed),
      grantable_actions: sorted(draft.grantable),
      page,
      size: 50,
    },
    throwOnError: true,
  });
  return response.data;
}

/** 패스키로 저장 — 만들기는 새 역할, 고치기는 새 버전. 돌려준 값은 역할 ID */
export async function saveRole(
  draft: RoleDraft,
  impactFingerprint: string | null,
  requestKey: string,
): Promise<string> {
  const approval = await approveWithPasskey({
    target_kind: '권한 역할',
    ...(draft.roleId ? { target_id: draft.roleId } : {}),
    target_version: 1,
    request_digest: await roleDigest(draft, impactFingerprint),
  });
  if (draft.roleId) {
    const saved = await putOrgRolesRoleId({
      headers: writeHeaders(requestKey),
      path: { role_id: draft.roleId },
      body: {
        base_version: draft.baseVersion ?? 1,
        allowed_actions: sorted(draft.allowed),
        grantable_actions: sorted(draft.grantable),
        approval_id: approval.id,
        ...(impactFingerprint ? { impact_fingerprint: impactFingerprint } : {}),
      },
      throwOnError: true,
    });
    return saved.data.id ?? draft.roleId;
  }
  const created = await postOrgRoles({
    headers: writeHeaders(requestKey),
    body: {
      name: draft.name.trim(),
      role_class: draft.roleClass,
      scope_kind: draft.scopeKind,
      allowed_actions: sorted(draft.allowed),
      grantable_actions: sorted(draft.grantable),
      approval_id: approval.id,
    },
    throwOnError: true,
  });
  return created.data.id ?? '';
}

/** 보관 · 복원 — 받은 사람이 없을 때만 되므로 패스키를 다시 확인하지 않는다 */
export async function archiveRole(
  roleId: string,
  baseVersion: number,
  restore: boolean,
  requestKey: string,
): Promise<void> {
  const call = restore ? postOrgRolesRoleIdRestore : postOrgRolesRoleIdArchive;
  await call({
    headers: writeHeaders(requestKey),
    path: { role_id: roleId },
    body: { base_version: baseVersion },
    throwOnError: true,
  });
}
