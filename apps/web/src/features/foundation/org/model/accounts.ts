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

/** 조직 전체에 켜는 권한 하나 — 덮기를 계산하려고 허용 행위(행위 · 범위)를 함께 든다 */
export interface OrgChoice extends RoleOption {
  actions: string[];
}

/**
 * 역할 여러 개 켜기 — 역할 목록을 범위에 따라 나눈다. 역할 번호가 아니라 자료로 가른다.
 * - 바탕: 허용 행위가 없는 제품 기본 일반 역할(조직 구성원) — 모든 업무 계정에 붙고 끄지 못한다
 * - 조직 전체: 범위가 조직인 일반 역할 — 켜는 대로 여럿
 * - 프로젝트 역할: 범위가 프로젝트인 일반 역할 — 프로젝트마다 켜는 대로 여럿
 * - 승인: 승인 전용 역할 — 같은 패스키를 다시 확인하는 길로만 주므로 여기서는 켜지 않는다(까닭을 보인다)
 */
export interface GrantChoices {
  base: RoleOption | null;
  org: OrgChoice[];
  project: RoleOption[];
  approver: RoleOption | null;
}

export function grantChoices(response: GetOrgRolesResponse | undefined): GrantChoices {
  const choices: GrantChoices = { base: null, org: [], project: [], approver: null };
  const seen = new Set<string>();
  for (const row of response?.items ?? []) {
    if (!row.id || seen.has(row.id)) {
      continue;
    }
    seen.add(row.id);
    if (row.scope === '서비스' || row.role_class === '주인' || row.role_class === '서비스') {
      continue;
    }
    const option: RoleOption = {
      id: row.id,
      name: row.name,
      scope: row.scope === '조직' || row.scope === '프로젝트' ? row.scope : null,
      version: row.version,
      ...(row.role_class === '승인 전용' ? { roleClass: row.role_class } : {}),
    };
    if (row.role_class === '승인 전용') {
      // 승인 전용 역할은 위임 상한과 따로 정한 권한으로 준다 — 줄 수 있는지는 저장할 때 서버가 판정한다
      choices.approver ??= { ...option, scope: '프로젝트' };
      continue;
    }
    if (row.grantable === false || (option.scope === null && row.actions.length > 0)) {
      // 줄 수 없는 역할과 범위가 섞인 역할(서버가 받지 않는다)은 고를 수 없다
      continue;
    }
    if (row.product_role && row.actions.length === 0) {
      choices.base ??= option;
    } else if (option.scope === '프로젝트') {
      choices.project.push(option);
    } else {
      choices.org.push({
        ...option,
        actions: row.actions.map((action) => `${action.action_id}@${action.scope}`),
      });
    }
  }
  const byName = (a: RoleOption, b: RoleOption) => a.name.localeCompare(b.name, 'ko');
  choices.org.sort(byName);
  choices.project.sort(byName);
  return choices;
}

/**
 * 이 칸을 덮는 다른 칸 — 켠(또는 받은) 칸 가운데 이 칸의 행위를 모두 가진 것.
 * 덮이면 화면은 「들어 있음」으로 보이고 따로 보내지 않는다. 없으면 undefined
 */
export function coveredBy(choice: OrgChoice, on: ReadonlyArray<OrgChoice>): OrgChoice | undefined {
  return on.find(
    (other) =>
      other.id !== choice.id &&
      choice.actions.length > 0 &&
      choice.actions.every((action) => other.actions.includes(action)),
  );
}

/** 프로젝트 한 줄 — 프로젝트 하나에 켠 프로젝트 역할 여럿 */
export interface ProjectPick {
  key: string;
  projectId: string;
  roleIds: string[];
}

export type ProjectPickError = 'project' | 'empty' | 'duplicate';

/** 프로젝트 줄의 잘못 — 줄마다. 잘못이 없으면 빈 객체 */
export function projectPickErrors(
  rows: ReadonlyArray<ProjectPick>,
): Record<string, ProjectPickError> {
  const errors: Record<string, ProjectPickError> = {};
  const seen = new Set<string>();
  for (const row of rows) {
    if (row.projectId === '') {
      errors[row.key] = 'project';
    } else if (row.roleIds.length === 0) {
      errors[row.key] = 'empty';
    } else if (seen.has(row.projectId)) {
      errors[row.key] = 'duplicate';
    }
    seen.add(row.projectId);
  }
  return errors;
}

/** 붙일 할당 하나 — 역할과, 프로젝트 범위면 그 프로젝트 */
export interface PickedGrant {
  role: RoleOption;
  projectId: string | null;
}

/**
 * 켠 칸을 할당 목록으로 — 바탕 · 덮이지 않은 조직 역할 · 프로젝트 줄마다 켠 역할.
 * held: 이미 받은 조직 범위 역할(역할 탭) — 그 칸과 그 칸이 덮는 칸은 보내지 않는다
 */
export function pickedGrants(
  choices: GrantChoices,
  orgOn: ReadonlySet<string>,
  rows: ReadonlyArray<ProjectPick>,
  held: ReadonlySet<string> = new Set(),
  baseAlways = true,
): PickedGrant[] {
  const grants: PickedGrant[] = [];
  const base = choices.base;
  if (base && !held.has(base.id) && (baseAlways || orgOn.has(base.id))) {
    grants.push({ role: base, projectId: null });
  }
  const on = choices.org.filter((choice) => orgOn.has(choice.id) || held.has(choice.id));
  for (const choice of choices.org) {
    if (orgOn.has(choice.id) && !held.has(choice.id) && !coveredBy(choice, on)) {
      grants.push({ role: choice, projectId: null });
    }
  }
  for (const row of rows) {
    const approver = choices.approver;
    const picked = [
      ...choices.project.filter((option) => row.roleIds.includes(option.id)),
      ...(approver && row.roleIds.includes(approver.id) ? [approver] : []),
    ];
    for (const role of picked) {
      if (row.projectId) {
        grants.push({ role, projectId: row.projectId });
      }
    }
  }
  return grants;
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
  /** 붙일 할당 — 바탕 · 켠 조직 역할 · 프로젝트 줄마다 켠 역할(한 요청으로 함께) */
  grants: PickedGrant[];
}
