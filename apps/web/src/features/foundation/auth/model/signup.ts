import {
  postAuthEmailCodes,
  postAuthEmailCodesVerify,
  postAuthSignup,
} from '../../../../shared/api/generated/sdk.gen';
import type {
  PostAuthEmailCodesResponse,
  PostAuthSignupData,
  PostAuthSignupResponse,
} from '../../../../shared/api/generated/types.gen';
import { zPostAuthSignupBody } from '../../../../shared/api/generated/zod.gen';
import { writeHeaders } from '../../../../shared/api/write-headers';

/** 가입 문의 지금 값 */
export type SignupGate = '열림' | '초대만' | '닫힘';

/** 동의하는 문서의 지금 버전 */
export interface LegalVersions {
  terms: number;
  privacy: number;
}

type Consent = PostAuthSignupData['body']['consents'][number];

/**
 * 동의 기록으로 남길 줄을 만든다.
 * - 이용약관 동의 · 개인정보 처리방침 고지 확인은 그때의 문서 버전과 함께
 * - 만 14세 이상은 자기 확인으로만(생년월일을 받지 않는다)
 * - 선택 동의는 끄고 가입해도 된다 — 꺼도 「거부」로 남긴다
 */
export function buildConsents(versions: LegalVersions, newsMail: boolean): Consent[] {
  return [
    {
      item: '이용약관 동의',
      legal_kind: '이용약관',
      legal_version: versions.terms,
      choice: '동의',
    },
    {
      item: '개인정보 처리방침 고지 확인',
      legal_kind: '개인정보 처리방침',
      legal_version: versions.privacy,
      choice: '동의',
    },
    { item: '만 14세 이상 자기 확인', choice: '동의' },
    { item: '선택 동의(제품 소식 메일)', choice: newsMail ? '동의' : '거부' },
  ];
}

/** 칸의 형식 검사 — 계약에서 만든 검증 스키마만 쓴다(손으로 다시 쓰지 않는다) */
const FIELDS = zPostAuthSignupBody.shape;

export function validEmail(value: string): boolean {
  return FIELDS.email.safeParse(value.trim()).success;
}

export function validOrganizationName(value: string): boolean {
  return FIELDS.organization_name.safeParse(value.trim()).success;
}

export function validDisplayName(value: string): boolean {
  return FIELDS.display_name.safeParse(value.trim()).success;
}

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

export interface SignupInput {
  email: string;
  organizationName: string;
  displayName: string;
  flowToken: string;
  emailCodeId: string;
  invitationCode: string | null;
  versions: LegalVersions;
  newsMail: boolean;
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

/**
 * 주소의 # 조각에서 초대 코드를 읽는다 — # 뒤는 서버로 가지 않아 서버 기록에 남지 않는다.
 * 읽은 뒤에는 주소에서 지운다(부르는 쪽).
 */
export function readFragmentCode(hash: string): string | null {
  const value = decodeURIComponent(hash.startsWith('#') ? hash.slice(1) : hash).trim();
  return value.length > 0 && value.length <= 200 ? value : null;
}
