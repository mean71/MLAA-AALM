import { expect, test } from 'vitest';
import {
  assertionToJson,
  creationOptionsFromJson,
  fromBase64Url,
  registrationToJson,
  requestOptionsFromJson,
  toBase64Url,
} from './webauthn';

function bytes(...values: number[]): ArrayBuffer {
  return new Uint8Array(values).buffer;
}

test('바이트와 base64url 글을 서로 바꾼다 — 채움 없이, + / 대신 - _', () => {
  expect(toBase64Url(bytes(251, 255, 254))).toBe('-__-');
  expect(toBase64Url(bytes(1))).toBe('AQ');
  expect([...new Uint8Array(fromBase64Url('-__-'))]).toEqual([251, 255, 254]);
  expect([...new Uint8Array(fromBase64Url('AQ'))]).toEqual([1]);
});

test('등록 옵션의 도전값 · 사용자 ID · 뺄 자격 ID를 바이트로 바꾼다', () => {
  const options = creationOptionsFromJson({
    challenge: 'AQID',
    rp: { id: 'localhost', name: 'MLAA' },
    user: { id: 'BAU', name: 'owner', displayName: '소유자 계정' },
    pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
    excludeCredentials: [{ type: 'public-key', id: 'Bg' }],
    authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
  });

  expect([...new Uint8Array(options.challenge as ArrayBuffer)]).toEqual([1, 2, 3]);
  expect([...new Uint8Array(options.user.id as ArrayBuffer)]).toEqual([4, 5]);
  expect([...new Uint8Array(options.excludeCredentials![0].id as ArrayBuffer)]).toEqual([6]);
  expect(options.authenticatorSelection?.residentKey).toBe('required');
});

test('로그인 옵션의 도전값을 바이트로 바꾼다', () => {
  const options = requestOptionsFromJson({
    challenge: 'AQID',
    rpId: 'localhost',
    userVerification: 'required',
  });

  expect([...new Uint8Array(options.challenge as ArrayBuffer)]).toEqual([1, 2, 3]);
  expect(options.allowCredentials).toBeUndefined();
});

test('브라우저가 만든 등록 자료와 로그인 서명을 글로 바꾼다', () => {
  const registration = registrationToJson({
    id: 'cred',
    rawId: bytes(1),
    authenticatorAttachment: 'platform',
    getClientExtensionResults: () => ({}),
    response: {
      clientDataJSON: bytes(2),
      attestationObject: bytes(3),
      getTransports: () => ['internal'],
    },
  } as unknown as PublicKeyCredential);
  expect(registration).toEqual({
    id: 'cred',
    rawId: 'AQ',
    type: 'public-key',
    response: { clientDataJSON: 'Ag', attestationObject: 'Aw', transports: ['internal'] },
    authenticatorAttachment: 'platform',
    clientExtensionResults: {},
  });

  const assertion = assertionToJson({
    id: 'cred',
    rawId: bytes(1),
    getClientExtensionResults: () => ({}),
    response: {
      clientDataJSON: bytes(2),
      authenticatorData: bytes(3),
      signature: bytes(4),
      userHandle: bytes(5),
    },
  } as unknown as PublicKeyCredential);
  expect(assertion.response).toEqual({
    clientDataJSON: 'Ag',
    authenticatorData: 'Aw',
    signature: 'BA',
    userHandle: 'BQ',
  });
});
