import type {
  GetOrgAccountsAccountIdActivationCodesResponse,
  GetOrgAccountsAccountIdResponse,
  GetOrgAccountsResponse,
  GetOrgRolesResponse,
} from '../../../../shared/api/generated/types.gen';

/** 첫 업무 계정에 따로 켜는 권한 — 프로젝트 만들기(조직 전체) */
export const WORK_ACCOUNT_ACTION = 'P-PROJECT-CREATE';

/** 계정 목록을 읽는 쪽 크기 — 목록 조회가 받는 가장 큰 값 */
export const ACCOUNT_PAGE_SIZE = 100;

/**
 * 내 업무 계정의 상태
 * - none: 아직 없음
 * - unlinked: 만들어짐 · 연결 안 됨(발급은 됐고 연결이 실패했을 때 — 화면을 다시 열어도 서버에서 다시 찾는다)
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

/** 쪽마다 읽은 계정 목록을 하나로 — 아직 읽지 못한 쪽은 건너뛴다 */
export function mergeAccountPages(
  pages: ReadonlyArray<GetOrgAccountsResponse | undefined>,
): GetOrgAccountsResponse | undefined {
  const [first] = pages;
  if (!first) return undefined;
  return { ...first, items: pages.flatMap((page) => page?.items ?? []) };
}

/**
 * 한 번도 사람이 이어지지 않은 업무 계정 전부.
 * 발급은 됐고 연결이 끊긴 단계를 화면을 다시 열어도 이어 가려고 찾는다.
 */
export function unlinkedWorkAccounts(accounts: GetOrgAccountsResponse | undefined): string[] {
  return (accounts?.items ?? [])
    .filter((account) => account.kind === '작업' && !account.linked && !account.member_id)
    .map((account) => account.id)
    .sort();
}

/** 이어 갈 수 있는 계정 하나 — 소유자가 알아보고 고를 수 있게 이름과 발급한 때를 함께 */
export interface ResumeCandidate {
  id: string;
  display: string;
  issuedAt: string | undefined;
}

/**
 * 이어 갈 후보 전부 — 조건(resumable)에 맞는 계정을 가장 최근에 발급한 것부터.
 * 어느 것도 저절로 고르지 않는다: 하나뿐이어도 소유자가 고른다.
 */
export function resumeCandidates(
  details: ReadonlyArray<GetOrgAccountsAccountIdResponse | undefined>,
  myAccountId: string | undefined,
): ResumeCandidate[] {
  return details
    .filter((detail): detail is GetOrgAccountsAccountIdResponse => resumable(detail, myAccountId))
    .map((detail) => ({ id: detail.id, display: detail.display, issuedAt: detail.issued_at }))
    .sort((a, b) => (b.issuedAt ?? '').localeCompare(a.issuedAt ?? '') || b.id.localeCompare(a.id));
}

/**
 * 이어 갈 수 있는 계정인가 — 내가(이 소유자 계정이) 발급했고 폐기하지 않았으며 「프로젝트 만들기」를 직접 켠 계정만.
 * 남이 다른 사람에게 주려고 발급해 둔 계정을 내 구성원에 잇지 않는다.
 */
export function resumable(
  detail: GetOrgAccountsAccountIdResponse | undefined,
  myAccountId: string | undefined,
): boolean {
  return (
    !!detail &&
    !!myAccountId &&
    detail.issuer_id === myAccountId &&
    !detail.retired_at &&
    (detail.action_grants ?? []).some(
      (grant) => grant.action_id === WORK_ACCOUNT_ACTION && grant.state !== '꺼짐',
    )
  );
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
