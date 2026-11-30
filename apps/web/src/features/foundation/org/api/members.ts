import {
  postOrgAccountsAccountIdRetire,
  postOrgAccountsAccountIdUnlink,
  postOrgActivationCodesCodeIdResend,
  postOrgActivationCodesCodeIdRevoke,
  putOrgMembersMemberId,
} from '../../../../shared/api/generated/sdk.gen';
import { writeHeaders } from '../../../../shared/api/write-headers';
import { internationalPhone } from '../model/accounts';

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
