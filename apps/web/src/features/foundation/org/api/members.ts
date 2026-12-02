import { useQuery } from '@tanstack/react-query';

import { getOrgMembersOptions } from '../../../../shared/api/generated/@tanstack/react-query.gen';
import {
  postOrgAccountsAccountIdLink,
  postOrgAccountsAccountIdRetire,
  postOrgAccountsAccountIdUnlink,
  postOrgActivationCodesCodeIdResend,
  postOrgActivationCodesCodeIdRevoke,
  putOrgMembersMemberId,
} from '../../../../shared/api/generated/sdk.gen';
import { writeHeaders } from '../../../../shared/api/write-headers';
import { internationalPhone } from '../model/accounts';

/** 계정에 이을 구성원 — 이어진 계정이 없는 구성원이 위에(서버 차례), 앞 100명. q는 이름 · 이메일 */
export function useLinkableMembers(q: string, enabled: boolean) {
  return useQuery({
    ...getOrgMembersOptions({ query: { page: 1, size: 100, ...(q ? { q } : {}) } }),
    enabled,
    retry: false,
  });
}

/**
 * 연결이 없는 계정에 구성원 잇기(다시 연결) — 다른 길로 본인을 확인한 표시와 함께 보낸다.
 * 활성화 링크는 구성원 이메일로 보내고 응답의 코드 원문은 버린다(발급과 같음).
 */
export async function linkMember(accountId: string, memberId: string, requestKey: string) {
  await postOrgAccountsAccountIdLink({
    headers: writeHeaders(requestKey),
    path: { account_id: accountId },
    body: { member_id: memberId, confirmed_out_of_band: true, send_link_mail: true },
    throwOnError: true,
  });
}

export interface MemberInput {
  name: string;
  email: string;
  /** 숫자만 — 비우면 번호를 지운다 */
  phone: string;
}

/** 구성원 고치기 — 이메일을 바꾸면 서버가 인증 상태를 미인증으로 되돌린다. 보내지 않은 휴대폰은 비운다 */
export async function saveMember(memberId: string, input: MemberInput, requestKey: string) {
  const phone = internationalPhone(input.phone);
  await putOrgMembersMemberId({
    headers: writeHeaders(requestKey),
    path: { member_id: memberId },
    body: {
      name: input.name.trim(),
      email: input.email.trim(),
      ...(phone ? { phone } : {}),
    },
    throwOnError: true,
  });
}

/** 연결 해제 — 그 사람의 패스키 · 세션이 이 계정에서 무효가 된다. 계정과 역할 할당은 남는다 */
export async function unlinkAccount(accountId: string, requestKey: string) {
  await postOrgAccountsAccountIdUnlink({
    headers: writeHeaders(requestKey),
    path: { account_id: accountId },
    body: {},
    throwOnError: true,
  });
}

/** 계정 삭제(폐기) — 지우지 않고 폐기 시각을 남긴다. 연결이 있으면 같은 처리에서 끊긴다 */
export async function retireAccount(accountId: string, requestKey: string) {
  await postOrgAccountsAccountIdRetire({
    headers: writeHeaders(requestKey),
    path: { account_id: accountId },
    body: {},
    throwOnError: true,
  });
}

/** 활성화 코드 철회 */
export async function revokeCode(codeId: string, requestKey: string) {
  await postOrgActivationCodesCodeIdRevoke({
    headers: writeHeaders(requestKey),
    path: { code_id: codeId },
    body: {},
    throwOnError: true,
  });
}

/**
 * 활성화 코드 다시 보내기 — 쓰지 않은 옛 코드는 서버가 철회하고 새 코드를 낸다.
 * 활성화 코드 값은 화면에 두지 않고 메일로만 보내므로 링크 메일을 늘 함께 보내고, 응답의 코드 원문은 버린다.
 */
export async function resendCode(codeId: string, requestKey: string) {
  await postOrgActivationCodesCodeIdResend({
    headers: writeHeaders(requestKey),
    path: { code_id: codeId },
    body: { send_link_mail: true },
    throwOnError: true,
  });
}
