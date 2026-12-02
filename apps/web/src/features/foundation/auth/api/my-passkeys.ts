import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  postMePasskeys,
  postMePasskeysAuthenticatorIdRemove,
  postMePasskeysOptions,
} from '../../../../shared/api/generated/sdk.gen';
import { qOptions } from '../../../../shared/api/queries.generated';
import { writeHeaders } from '../../../../shared/api/write-headers';
import { creationOptionsFromJson, registrationToJson } from '../../../../shared/lib/webauthn';
import { emptyInputDigest, labelInput } from '../model/my-passkeys';
import { approveWithPasskey } from './approval';

const TARGET_KIND = '확인 수단 추가·삭제';

/** 기기의 패스키 창을 끝까지 마치지 못함 — 취소 · 시간 지남 · 이미 등록된 기기 */
export class DeviceCeremonyError extends Error {
  constructor(readonly reason: 'cancelled' | 'exists' | 'failed') {
    super(reason);
    this.name = 'DeviceCeremonyError';
  }
}

/** 내 패스키 목록(지운 것까지) */
export function useMyPasskeys() {
  return useQuery(qOptions('Q-0019-12', 'get_me_passkeys'));
}

export function useRefreshMyPasskeys() {
  const client = useQueryClient();
  return () =>
    client.invalidateQueries({ queryKey: qOptions('Q-0019-12', 'get_me_passkeys').queryKey });
}

/**
 * 패스키 더하기 — 먼저 이미 등록된 패스키로 다시 확인하고(승인), 확인된 뒤에만 기기의 패스키 창을 띄워
 * 새 패스키를 만든 뒤, 그 승인과 함께 저장한다. 다시 확인을 마치지 못하면 기기 창을 띄우지 않는다.
 */
export async function addMyPasskey(label: string, requestKey: string): Promise<string> {
  const approval = await approveWithPasskey({
    target_kind: TARGET_KIND,
    target_version: 1,
    request_digest: await emptyInputDigest(),
  });
  const start = await postMePasskeysOptions({ headers: writeHeaders(), throwOnError: true });
  let credential: Credential | null;
  try {
    credential = await navigator.credentials.create({
      publicKey: creationOptionsFromJson(start.data.public_key),
    });
  } catch (error) {
    const name = error instanceof DOMException ? error.name : '';
    // 이미 이 계정의 패스키가 있는 기기면 기기가 거절한다(서버가 낸 목록으로)
    throw new DeviceCeremonyError(
      name === 'NotAllowedError' ? 'cancelled' : name === 'InvalidStateError' ? 'exists' : 'failed',
    );
  }
  if (!credential) {
    throw new DeviceCeremonyError('cancelled');
  }
  const deviceLabel = labelInput(label);
  const done = await postMePasskeys({
    headers: writeHeaders(requestKey),
    body: {
      ceremony_id: start.data.ceremony_id,
      credential: registrationToJson(credential as PublicKeyCredential),
      approval_id: approval.id,
      ...(deviceLabel ? { device_label: deviceLabel } : {}),
    },
    throwOnError: true,
  });
  return done.data.authenticator_id;
}

/** 패스키 지우기 — 이미 등록된 패스키로 다시 확인한 승인을 그 패스키에 묶어 보낸다 */
export async function removeMyPasskey(authenticatorId: string, requestKey: string): Promise<void> {
  const approval = await approveWithPasskey({
    target_kind: TARGET_KIND,
    target_id: authenticatorId,
    target_version: 1,
    request_digest: await emptyInputDigest(),
  });
  await postMePasskeysAuthenticatorIdRemove({
    headers: writeHeaders(requestKey),
    path: { authenticator_id: authenticatorId },
    body: { approval_id: approval.id },
    throwOnError: true,
  });
}
