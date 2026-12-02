import {
  postOpsInvitations,
  postOpsInvitationsInvitationIdRevoke,
} from '../../../../shared/api/generated/sdk.gen';
import type { OpsInvitationCreated } from '../../../../shared/api/generated/types.gen';
import { useWriteInvalidation } from '../../../../shared/api/invalidation';
import { writeHeaders } from '../../../../shared/api/write-headers';

/**
 * 가입 초대 하나를 만든다 — 링크와 코드의 원문은 이 응답에만 온다.
 * 서비스는 초대를 보내지 않는다(만든 사람이 받는 사람에게 전한다).
 */
export async function createInvitation(input: {
  memo: string;
  expiresOn: string;
}): Promise<OpsInvitationCreated> {
  const memo = input.memo.trim();
  const result = await postOpsInvitations({
    headers: writeHeaders(),
    body: { expires_on: input.expiresOn, ...(memo ? { memo } : {}) },
    throwOnError: true,
  });
  return result.data;
}

/** 안 쓰인 초대를 회수한다 — 되돌릴 수 없다 */
export async function revokeInvitation(invitationId: string, reason: string): Promise<void> {
  await postOpsInvitationsInvitationIdRevoke({
    headers: writeHeaders(),
    path: { invitation_id: invitationId },
    body: { reason: reason.trim() },
    throwOnError: true,
  });
}

/** 만들거나 회수한 뒤 초대 목록을 다시 읽는다 — 생성된 무효화 표대로 */
export function useInvitationRefresh() {
  return useWriteInvalidation(
    ['post_ops_invitations', 'post_ops_invitations_invitation_id_revoke'],
    {},
  );
}
