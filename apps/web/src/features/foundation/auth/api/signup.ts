import {
  postAuthEmailCodes,
  postAuthEmailCodesVerify,
  postAuthSignup,
} from '../../../../shared/api/generated/sdk.gen';
import type {
  PostAuthEmailCodesResponse,
  PostAuthSignupResponse,
} from '../../../../shared/api/generated/types.gen';

import { writeHeaders } from '../../../../shared/api/write-headers';
import { buildConsents, type SignupInput } from '../model/signup';

/** 가입 확인 인증번호를 보낸다 — 화면을 열기만 해서는 보내지 않는다 */
export async function sendSignupCode(
  email: string,
  invitationCode: string | null,
): Promise<PostAuthEmailCodesResponse> {
  const { data } = await postAuthEmailCodes({
    headers: writeHeaders(),
    body: {
      purpose: '가입',
      email: email.trim(),
      ...(invitationCode ? { invitation_code: invitationCode } : {}),
    },
    throwOnError: true,
  });
  return data;
}

/** 인증번호를 맞춰 본다 — 맞으면 가입 요청에 실을 확인 ID를 돌려준다 */
export async function verifySignupCode(flowToken: string, code: string): Promise<string> {
  const { data } = await postAuthEmailCodesVerify({
    headers: writeHeaders(),
    body: { flow_token: flowToken, code: code.trim() },
    throwOnError: true,
  });
  return data.email_code_ids[0];
}

/**
 * 가입 — 조직과 소유자 계정이 생긴다. 응답의 가입 등록 코드와 복구 코드는 원문이 이 응답에만 온다:
 * 화면의 메모리에만 두고 주소 · 브라우저 저장소에 남기지 않는다.
 * 요청 번호를 넘기면 끊겨서 다시 보낼 때 두 번 가입되지 않는다.
 */
export async function signup(
  input: SignupInput,
  requestKey: string,
): Promise<PostAuthSignupResponse> {
  const { data } = await postAuthSignup({
    headers: writeHeaders(requestKey),
    body: {
      email: input.email.trim(),
      organization_name: input.organizationName.trim(),
      display_name: input.displayName.trim(),
      flow_token: input.flowToken,
      email_code_id: input.emailCodeId,
      ...(input.invitationCode ? { invitation_code: input.invitationCode } : {}),
      age_confirmed: true,
      consents: buildConsents(input.versions, input.newsMail),
    },
    throwOnError: true,
  });
  return data;
}
