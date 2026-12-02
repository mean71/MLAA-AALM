import { postApprovalChallenges, postApprovals } from '../../../../shared/api/generated/sdk.gen';
import type {
  PostApprovalChallengesData,
  PostApprovalsResponse,
} from '../../../../shared/api/generated/types.gen';
import { writeHeaders } from '../../../../shared/api/write-headers';
import { assertionToJson, requestOptionsFromJson } from '../../../../shared/lib/webauthn';

/** 승인할 대상 — 종류 · ID · 내가 본 버전(변경 요청이면 내가 본 영향 범위의 지문까지) */
export type ApprovalTarget = Pick<
  PostApprovalChallengesData['body'],
  | 'target_kind'
  | 'target_id'
  | 'target_version'
  | 'project_id'
  | 'request_digest'
  | 'approval_request_id'
  | 'impact_fingerprint'
  | 'role_id'
>;

/**
 * 승인 — 그 자리에서 본인임을 패스키로 다시 확인한다.
 * 도전값 발급(승인 대상 버전과 묶임) → 기기의 패스키 창 → 서명을 그대로 보내 승인 기록을 남긴다.
 * 도전값은 한 번만 쓰인다: 실패하면 처음부터 다시 한다.
 */
export async function approveWithPasskey(target: ApprovalTarget): Promise<PostApprovalsResponse> {
  const challenge = await postApprovalChallenges({
    headers: writeHeaders(),
    body: target,
    throwOnError: true,
  });
  const credential = await navigator.credentials.get({
    publicKey: requestOptionsFromJson(challenge.data.public_key),
  });
  if (!credential) {
    throw new Error('패스키 창이 서명을 돌려주지 않았다');
  }
  const approval = await postApprovals({
    headers: writeHeaders(),
    body: {
      challenge_id: challenge.data.id,
      credential: assertionToJson(credential as PublicKeyCredential),
      // 역할 할당 승인은 열 때와 같은 역할을 다시 보낸다 — 서버가 역할 종류로 승인 행위를 정한다
      ...(target.role_id ? { role_id: target.role_id } : {}),
    },
    throwOnError: true,
  });
  return approval.data;
}
