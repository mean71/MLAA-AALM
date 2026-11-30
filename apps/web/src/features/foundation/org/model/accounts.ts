import type {
  GetOrgAccountsResponse,
  GetOrgRolesResponse,
} from '../../../../shared/api/generated/types.gen';
import { zPostOrgMembersBody } from '../../../../shared/api/generated/zod.gen';

/** 계정 표의 한 줄 */
export type AccountRow = GetOrgAccountsResponse['items'][number];

/** 고를 수 있는 권한 역할 */
export interface RoleOption {
  id: string;
  name: string;
  /**
   * 이 역할이 걸리는 범위 — 프로젝트면 발급할 때 프로젝트를 고른다.
   * 서버가 범위를 알려 주지 않으면 null: 그때는 발급하는 사람이 범위(조직 전체 또는 프로젝트 하나)를 고른다
   */
  scope: '조직' | '프로젝트' | null;
  /** 지금 버전 — 역할을 줄 때 화면이 본 버전을 함께 보낸다 */
  version: number;
  roleClass?: GetOrgRolesResponse['items'][number]['role_class'];
}

/**
 * 역할 목록을 고를 수 있는 것만 남겨 역할마다 하나로 접는다.
 * - 주인 역할 · 서비스 역할은 조직이 주는 것이 아니라 뺀다
 * - 내가 줄 수 없는 역할은 뺀다(서버가 알려 줄 때)
 */
export function roleOptions(
  response: GetOrgRolesResponse | undefined,
  includeApproval = false,
): RoleOption[] {
  const byId = new Map<string, RoleOption>();
  for (const row of response?.items ?? []) {
    if (!row.id || byId.has(row.id)) {
      continue;
    }
    if (row.scope === '서비스' || row.role_class === '주인' || row.role_class === '서비스') {
      continue;
    }
    if (row.grantable === false && !(includeApproval && row.role_class === '승인 전용')) {
      continue;
    }
    byId.set(row.id, {
      id: row.id,
      name: row.name,
      scope: row.scope === '조직' || row.scope === '프로젝트' ? row.scope : null,
      version: row.version,
      ...(row.role_class === '승인 전용' ? { roleClass: row.role_class } : {}),
    });
  }
  return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name, 'ko'));
}

/** 계정 표의 「계정」 칸 — 연결이 있으면 구성원 이름, 없으면 「연결 없음 · 계정 종류 · 짧은 계정 번호」 */
export function accountLabel(row: AccountRow): string {
  return row.linked && row.member_name ? row.member_name : `${row.display} · ${shortId(row.id)}`;
}

/** 짧은 계정 번호 — 계정 ID의 앞 여덟 글자 */
export function shortId(id: string): string {
  return id.slice(0, 8);
}

/** 계정 종류 표지 — 예외에만(소유자 · 서비스 관리자). 기본인 업무 계정은 표지 없음 */
export function kindBadge(
  kind: AccountRow['kind'],
): 'account.kind.owner' | 'account.kind.admin' | null {
  return kind === '소유자'
    ? 'account.kind.owner'
    : kind === '서비스 관리자'
      ? 'account.kind.admin'
      : null;
}

export type AccountState = 'deleted' | 'unlinked' | 'active' | 'pending';

/** 계정 상태 — 삭제됨 › 연결 없음 › 활성(이메일 인증됨) › 확인 대기 */
export function accountState(account: {
  linked: boolean;
  email_state?: string;
  retired_at?: string;
}): AccountState {
  if (account.retired_at) {
    return 'deleted';
  }
  if (!account.linked) {
    return 'unlinked';
  }
  return account.email_state === '인증됨' ? 'active' : 'pending';
}

export const STATE_TONE = {
  active: 'success',
  pending: 'warning',
  unlinked: 'neutral',
  deleted: 'neutral',
} as const;

/** 범위의 이름 — 조직 범위면 「조직 전체」, 프로젝트 범위면 그 프로젝트 이름(모르면 「프로젝트」) */
export function scopeName(
  scope: { scope_kind: string; scope_project_id?: string },
  projects: ReadonlyArray<{ id: string; name: string }> | undefined,
  orgLabel: string,
  projectLabel: string,
): string {
  if (scope.scope_kind !== '프로젝트') {
    return orgLabel;
  }
  return projects?.find((project) => project.id === scope.scope_project_id)?.name ?? projectLabel;
}

/** 받은 역할 — 범위와 역할의 짝. 많으면 앞의 셋과 나머지 수 */
export function roleSummary(
  row: AccountRow,
  scopeText: (scope: { scope_kind: string; scope_project_id?: string }) => string,
): { shown: string[]; more: number } {
  const all = (row.roles ?? []).map((role) =>
    `${scopeText(role)} · ${role.role_name ?? ''}`.trim(),
  );
  return { shown: all.slice(0, 3), more: Math.max(0, all.length - 3) };
}

const MEMBER = zPostOrgMembersBody.shape;

export function validMemberName(value: string): boolean {
  return MEMBER.name.safeParse(value.trim()).success;
}

export function validMemberEmail(value: string): boolean {
  return MEMBER.email.safeParse(value.trim()).success;
}

/** 휴대폰 번호 — 적었으면 숫자 10~11자리(줄표 없이) */
export function validPhone(value: string): boolean {
  const digits = value.trim();
  return digits === '' || (/^\d+$/.test(digits) && digits.length >= 10 && digits.length <= 11);
}

/** 나라 번호 — 첫 범위는 대한민국 하나 */
const COUNTRY = '+82';

/**
 * 화면에 적은 숫자(줄표 없이)를 국제 형식으로 바꾼다 — 앞의 0을 떼고 나라 번호를 붙인다.
 * 비었으면 빈 글(보내지 않음).
 */
export function internationalPhone(digits: string): string {
  const value = digits.trim();
  return value === '' ? '' : COUNTRY + value.replace(/^0/, '');
}

/** 저장된 번호를 화면에 적는 숫자로 — 국제 형식이면 나라 번호를 떼고 앞에 0을 붙인다 */
export function localPhone(stored: string | undefined): string {
  if (!stored) {
    return '';
  }
  return stored.startsWith(COUNTRY) ? '0' + stored.slice(COUNTRY.length) : stored;
}

/** 역할 할당의 범위 — 프로젝트를 골랐으면 그 프로젝트, 아니면 조직 전체 */
export function grantScope(
  role: RoleOption,
  projectId: string | null,
): { scope_kind: '조직' | '프로젝트'; scope_project_id?: string } {
  const kind = role.scope ?? (projectId ? '프로젝트' : '조직');
  return kind === '프로젝트' && projectId
    ? { scope_kind: '프로젝트', scope_project_id: projectId }
    : { scope_kind: '조직' };
}

export interface IssueInput {
  name: string;
  email: string;
  phone: string;
  role: RoleOption;
  /** 프로젝트 범위의 역할일 때 고른 프로젝트 */
  projectId: string | null;
}
