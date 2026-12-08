import { useQueries } from '@tanstack/react-query';

import {
  postOrgAccounts,
  postOrgAccountsAccountIdLink,
  postOrgActivationCodesCodeIdResend,
} from '../../../../shared/api/generated/sdk.gen';
import type { GetOrgAccountsResponse } from '../../../../shared/api/generated/types.gen';
import { qOptions } from '../../../../shared/api/queries.generated';
import { writeHeaders } from '../../../../shared/api/write-headers';
import { ACCOUNT_PAGE_SIZE, WORK_ACCOUNT_ACTION } from '../model/work-account';

/**
 * 계정 목록의 둘째 쪽부터 끝 쪽까지 — 첫 쪽이 알려 준 전체 수로 쪽 수를 셈한다.
 * 목록 조회에는 「연결 없음」 · 「발급한 계정」으로 거르는 조건이 없어, 연결하지 않은 내 업무 계정을 빠짐없이 찾으려면 쪽을 넘겨 모은다.
 */
export function useRestAccountPages(first: GetOrgAccountsResponse | undefined) {
  const pages = first ? Math.ceil(first.total / ACCOUNT_PAGE_SIZE) : 1;
  return useQueries({
    queries: Array.from({ length: Math.max(pages - 1, 0) }, (_, index) => ({
      ...qOptions('Q-0019-03', { query: { page: index + 2, size: ACCOUNT_PAGE_SIZE } }),
      retry: false,
    })),
  });
}

/** 계정 상세 여럿 — 발급한 계정 · 발급한 때 · 따로 켠 권한은 상세에만 있다 */
export function useAccountDetails(accountIds: readonly string[]) {
  return useQueries({
    queries: accountIds.map((id) => ({
      ...qOptions('Q-0019-17', { path: { account_id: id } }),
      retry: false,
    })),
  });
}

/**
 * 내 업무 계정 발급 — 조직 구성원 역할과, 따로 켜는 「프로젝트 만들기」(조직 전체)를 한 요청에 싣는다.
 * 사용자 발급과 같은 연산 · 같은 권한 판정 · 같은 감사다(가입 전용 연산이 없다).
 * 요청 번호를 넘겨받아, 끊겨서 다시 누르면 계정을 두 번 만들지 않는다.
 */
export async function issueWorkAccount(baseRoleId: string, requestKey: string): Promise<string> {
  const account = await postOrgAccounts({
    headers: writeHeaders(`${requestKey}-account`),
    body: {
      role_grants: [{ role_id: baseRoleId, scope_kind: '조직' }],
      action_grants: [{ action_id: WORK_ACCOUNT_ACTION, scope_kind: '조직' }],
    },
    throwOnError: true,
  });
  return account.data.id;
}

/** 내 구성원에 연결 — 확인 코드(활성화 코드)의 원문이 이 응답에서 한 번 나온다. 메일은 보내지 않는다(화면이 넘긴다) */
export async function linkWorkAccount(
  accountId: string,
  memberId: string,
  requestKey: string,
): Promise<string> {
  const linked = await postOrgAccountsAccountIdLink({
    headers: writeHeaders(`${requestKey}-link`),
    path: { account_id: accountId },
    body: { member_id: memberId },
    throwOnError: true,
  });
  return linked.data.activation_code;
}

/** 확인 코드 다시 받기 — 앞 코드는 못 쓰게 되고 새 코드의 원문이 이 응답에서 한 번 나온다 */
export async function reissueWorkAccountCode(codeId: string): Promise<string> {
  const resent = await postOrgActivationCodesCodeIdResend({
    headers: writeHeaders(),
    path: { code_id: codeId },
    body: {},
    throwOnError: true,
  });
  return resent.data.activation_code;
}
