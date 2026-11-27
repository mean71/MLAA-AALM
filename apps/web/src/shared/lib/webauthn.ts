import type {
  PasskeyAssertion,
  PasskeyCreationOptions,
  PasskeyRegistration,
  PasskeyRequestOptions,
} from '../api/generated/types.gen';

/** 바이트 → base64url 글(채움 없음) — 패스키 자료는 이 꼴로 서버와 주고받는다 */
export function toBase64Url(buffer: ArrayBuffer): string {
  let binary = '';
  for (const byte of new Uint8Array(buffer)) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

/** base64url 글 → 바이트 */
export function fromBase64Url(text: string): ArrayBuffer {
  const base64 = text.replaceAll('-', '+').replaceAll('_', '/');
  const binary = atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '='));
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes.buffer;
}

/** 서버가 준 등록 옵션(글) → 브라우저 패스키 창에 넘기는 꼴(바이트) */
export function creationOptionsFromJson(
  json: PasskeyCreationOptions,
): PublicKeyCredentialCreationOptions {
  return {
    challenge: fromBase64Url(json.challenge),
    rp: json.rp,
    user: { ...json.user, id: fromBase64Url(json.user.id) },
    pubKeyCredParams: json.pubKeyCredParams,
    timeout: json.timeout,
    excludeCredentials: json.excludeCredentials?.map((item) => ({
      type: item.type,
      id: fromBase64Url(item.id),
    })),
    authenticatorSelection: json.authenticatorSelection,
    attestation: json.attestation,
  };
}

/** 서버가 준 로그인 옵션(글) → 브라우저 패스키 창에 넘기는 꼴(바이트) */
export function requestOptionsFromJson(
  json: PasskeyRequestOptions,
): PublicKeyCredentialRequestOptions {
  return {
    challenge: fromBase64Url(json.challenge),
    rpId: json.rpId,
    timeout: json.timeout,
    userVerification: json.userVerification,
    allowCredentials: json.allowCredentials?.map((item) => ({
      type: item.type,
      id: fromBase64Url(item.id),
    })),
  };
}

/** 브라우저가 만든 등록 자료 → 서버에 그대로 보내는 꼴(글) */
export function registrationToJson(credential: PublicKeyCredential): PasskeyRegistration {
  const response = credential.response as AuthenticatorAttestationResponse;
  return {
    id: credential.id,
    rawId: toBase64Url(credential.rawId),
    type: 'public-key',
    response: {
      clientDataJSON: toBase64Url(response.clientDataJSON),
      attestationObject: toBase64Url(response.attestationObject),
      transports:
        typeof response.getTransports === 'function' ? response.getTransports() : undefined,
    },
    authenticatorAttachment: credential.authenticatorAttachment ?? undefined,
    clientExtensionResults: { ...credential.getClientExtensionResults() },
  };
}

/** 브라우저가 만든 로그인 서명 → 서버에 그대로 보내는 꼴(글) */
export function assertionToJson(credential: PublicKeyCredential): PasskeyAssertion {
  const response = credential.response as AuthenticatorAssertionResponse;
  return {
    id: credential.id,
    rawId: toBase64Url(credential.rawId),
    type: 'public-key',
    response: {
      clientDataJSON: toBase64Url(response.clientDataJSON),
      authenticatorData: toBase64Url(response.authenticatorData),
      signature: toBase64Url(response.signature),
      userHandle: response.userHandle ? toBase64Url(response.userHandle) : undefined,
    },
    clientExtensionResults: { ...credential.getClientExtensionResults() },
  };
}
