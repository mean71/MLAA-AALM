import {
  postOrgAccounts,
  postOrgAccountsAccountIdLink,
  postOrgMembers,
} from '../../../../shared/api/generated/sdk.gen';

import { writeHeaders } from '../../../../shared/api/write-headers';
import { grantScope, internationalPhone, type IssueInput } from '../model/accounts';

/**
 * 사용자 발급 — 구성원 등록 → 계정 발급(역할을 붙여) → 계정에 구성원 연결(활성화 링크를 메일로).
 * 세 요청은 차례로 간다. 요청 번호를 넘겨받아, 중간에 끊겨 다시 누르면 이미 된 단계는 같은 결과를 받는다.
 * 돌려주는 것은 새 계정의 ID — 활성화 코드 값은 받은 사람의 메일로만 가고 화면에 두지 않는다.
 */
export async function issueAccount(input: IssueInput, requestKey: string): Promise<string> {
  const member = await postOrgMembers({
    headers: writeHeaders(`${requestKey}-member`),
    body: {
      name: input.name.trim(),
      email: input.email.trim(),
      // 휴대폰은 국제 형식으로 보낸다(구성원 고치기와 같은 형식)
      ...(input.phone.trim() ? { phone: internationalPhone(input.phone) } : {}),
    },
    throwOnError: true,
  });
  const account = await postOrgAccounts({
    headers: writeHeaders(`${requestKey}-account`),
    body: {
      role_grants: input.grants.map((grant) => ({
        role_id: grant.role.id,
        ...grantScope(grant.role, grant.projectId),
      })),
    },
    throwOnError: true,
  });
  await postOrgAccountsAccountIdLink({
    headers: writeHeaders(`${requestKey}-link`),
    path: { account_id: account.data.id },
    body: { member_id: member.data.id, confirmed_out_of_band: true, send_link_mail: true },
    throwOnError: true,
  });
  return account.data.id;
}
