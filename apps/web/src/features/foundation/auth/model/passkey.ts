import {
  postAuthPasskeys,
  postAuthPasskeysOptions,
  postAuthSessions,
  postAuthSessionsOptions,
} from '../../../../shared/api/generated/sdk.gen';
import type { PostAuthSessionsResponse } from '../../../../shared/api/generated/types.gen';
import { writeHeaders } from '../../../../shared/api/write-headers';
import {
  assertionToJson,
  creationOptionsFromJson,
  registrationToJson,
  requestOptionsFromJson,
} from '../../../../shared/lib/webauthn';

/**
 * 패스키로 로그인 — 시작(서버 도전값) → 기기의 패스키 창 → 끝(서명을 그대로 보냄).
 * 계정이나 이메일을 넣지 않는다: 기기가 계정을 찾아 준다. 성공하면 서버가 세션 쿠키를 심는다.
 */
export async function loginWithPasskey(): Promise<PostAuthSessionsResponse> {
  const start = await postAuthSessionsOptions({ headers: writeHeaders(), throwOnError: true });
  const credential = await navigator.credentials.get({
    publicKey: requestOptionsFromJson(start.data.public_key),
  });
  if (!credential) {
    throw new Error('패스키 창이 서명을 돌려주지 않았다');
  }
  const done = await postAuthSessions({
    headers: writeHeaders(),
    body: {
      ceremony_id: start.data.ceremony_id,
      credential: assertionToJson(credential as PublicKeyCredential),
    },
    throwOnError: true,
  });
  return done.data;
}

/**
 * 첫 패스키 등록 — 가입 등록 코드나 활성화 코드로 시작한다.
 * 코드는 등록을 끝내는 요청에서 쓰이고 그 순간 쓸모없어진다. 등록은 세션을 만들지 않는다.
 */
export async function registerFirstPasskey(activationCode: string): Promise<void> {
  const start = await postAuthPasskeysOptions({
    headers: writeHeaders(),
    body: { activation_code: activationCode },
    throwOnError: true,
  });
  const credential = await navigator.credentials.create({
    publicKey: creationOptionsFromJson(start.data.public_key),
  });
  if (!credential) {
    throw new Error('패스키 창이 등록 자료를 돌려주지 않았다');
  }
  await postAuthPasskeys({
    headers: writeHeaders(),
    body: {
      ceremony_id: start.data.ceremony_id,
      activation_code: activationCode,
      credential: registrationToJson(credential as PublicKeyCredential),
    },
    throwOnError: true,
  });
}
