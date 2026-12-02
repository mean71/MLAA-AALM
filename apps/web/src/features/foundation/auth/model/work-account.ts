import type {
  GetOrgAccountsAccountIdActivationCodesResponse,
  GetOrgAccountsResponse,
  GetOrgRolesResponse,
} from '../../../../shared/api/generated/types.gen';

/** 첫 업무 계정에 따로 켜는 권한 — 프로젝트 만들기(조직 전체) */
export const WORK_ACCOUNT_ACTION = 'P-PROJECT';

/**
 * 내 업무 계정의 상태
 * - none: 아직 없음
 * - unlinked: 만들어짐 · 연결 안 됨(발급은 됐고 연결이 실패했을 때 — 이 화면이 기억하는 동안만 안다)
 * - no-passkey: 만들어짐 · 패스키 없음
 * - ready: 패스키 등록됨
 */
export type WorkAccountState = 'none' | 'unlinked' | 'no-passkey' | 'ready';

/** 내 구성원에 지금 이어진 업무 계정 — 없으면 null */
export function myWorkAccount(
  accounts: GetOrgAccountsResponse | undefined,
  memberId: string | undefined,
): string | null {
  if (!memberId) return null;
  const mine = accounts?.items.find(
    (account) => account.kind === '작업' && account.linked && account.member_id === memberId,
  );
  return mine?.id ?? null;
}

/** 그 계정의 활성화 코드 가운데 쓰인 것이 있으면 패스키가 등록된 것이다 */
export function passkeyRegistered(
  codes: GetOrgAccountsAccountIdActivationCodesResponse | undefined,
): boolean {
  return (codes?.items ?? []).some((code) => Boolean(code.used_at));
}

/** 아직 쓰지 않았고 철회하지 않은 활성화 코드 — 다시 받을 때 이 코드를 바꾼다 */
export function openCodeId(
  codes: GetOrgAccountsAccountIdActivationCodesResponse | undefined,
): string | null {
  const open = (codes?.items ?? []).find((code) => !code.used_at && !code.revoked_at);
  return open?.id ?? null;
}

export function workAccountState(input: {
  linkedAccountId: string | null;
  pendingAccountId: string | null;
  registered: boolean;
}): WorkAccountState {
  if (input.linkedAccountId) return input.registered ? 'ready' : 'no-passkey';
  return input.pendingAccountId ? 'unlinked' : 'none';
}

/** 모든 업무 계정에 붙는 바탕 역할(조직 구성원) — 허용 행위가 없는 제품 기본 일반 역할 */
export function baseRoleId(roles: GetOrgRolesResponse | undefined): string | null {
  const base = roles?.items.find(
    (role) => role.product_role && role.role_class === '일반' && role.actions.length === 0,
  );
  return base?.id ?? null;
}

/** 가입 ⑤(내 업무 계정 만들기)의 주소 — 로그인 뒤 돌아올 곳으로만 쓴다 */
export const WORK_ACCOUNT_PATH = '/signup?step=work-account';

/** 가입 ③ 뒤의 로그인 화면 — 소유자 계정으로 로그인하면 ⑤로 돌아온다 */
export const WORK_ACCOUNT_LOGIN_PATH = `/login?next=${encodeURIComponent(WORK_ACCOUNT_PATH)}`;

/** 첫 접속 화면의 주소 — 확인 코드는 주소의 # 조각으로 넘긴다(서버로 가지 않는다) */
export function activationPath(code: string): string {
  return `/activate#${encodeURIComponent(code)}`;
}
