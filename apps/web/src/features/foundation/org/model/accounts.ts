import {
  postOrgAccounts,
  postOrgAccountsAccountIdLink,
  postOrgMembers,
} from '../../../../shared/api/generated/sdk.gen';
import type {
  GetOrgAccountsResponse,
  GetOrgRolesResponse,
} from '../../../../shared/api/generated/types.gen';
import { zPostOrgMembersBody } from '../../../../shared/api/generated/zod.gen';
import { writeHeaders } from '../../../../shared/api/write-headers';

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
}

/** 역할 목록의 한 줄 — 계약의 칸에 더해 서버가 주는 갈래와 「내가 줄 수 있는가」를 읽는다 */
type RoleRow = NonNullable<GetOrgRolesResponse['items']>[number] & {
  role_class?: string;
  grantable?: boolean;
};

/**
 * 역할 목록을 고를 수 있는 것만 남겨 역할마다 하나로 접는다.
 * - 주인 역할 · 서비스 역할은 조직이 주는 것이 아니라 뺀다
 * - 내가 줄 수 없는 역할은 뺀다(서버가 알려 줄 때)
 */
export function roleOptions(response: GetOrgRolesResponse | undefined): RoleOption[] {
  const byId = new Map<string, RoleOption>();
  for (const row of (response?.items ?? []) as RoleRow[]) {
    if (!row.id || byId.has(row.id)) {
      continue;
    }
    if (row.scope === '서비스' || row.role_class === '주인' || row.role_class === '서비스') {
      continue;
    }
    if (row.grantable === false) {
      continue;
    }
    byId.set(row.id, {
      id: row.id,
      name: row.access_role_version_name ?? row.id,
      scope: row.scope === '조직' || row.scope === '프로젝트' ? row.scope : null,
      version: row.role_grantable_action_ver ?? 1,
    });
  }
  return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name, 'ko'));
}

/** 계정 표의 「계정」 칸 — 연결이 없으면 서버가 준 표시(연결 없음 · 계정 종류 · 짧은 번호)를 그대로 쓴다 */
export function accountLabel(row: AccountRow): string {
  return row.linked && row.member_name ? row.member_name : row.display;
}

/** 받은 역할 — 범위와 역할의 짝. 많으면 앞의 셋과 나머지 수 */
export function roleSummary(row: AccountRow): { shown: string[]; more: number } {
  const all = (row.roles ?? []).map((role) =>
    `${role.scope_kind} · ${role.role_name ?? ''}`.trim(),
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

/**
 * 사용자 발급 — 구성원 등록 → 계정 발급(역할을 붙여) → 계정에 구성원 연결(활성화 링크를 메일로).
 * 세 요청은 차례로 간다. 요청 번호를 넘겨받아, 중간에 끊겨 다시 누르면 이미 된 단계는 같은 결과를 받는다.
 */
export async function issueAccount(input: IssueInput, requestKey: string): Promise<void> {
  const member = await postOrgMembers({
    headers: writeHeaders(`${requestKey}-member`),
    body: {
      name: input.name.trim(),
      email: input.email.trim(),
      ...(input.phone.trim() ? { phone: input.phone.trim() } : {}),
    },
    throwOnError: true,
  });
  const account = await postOrgAccounts({
    headers: writeHeaders(`${requestKey}-account`),
    body: {
      role_grants: [
        {
          role_id: input.role.id,
          ...grantScope(input.role, input.projectId),
        },
      ],
    },
    throwOnError: true,
  });
  await postOrgAccountsAccountIdLink({
    headers: writeHeaders(`${requestKey}-link`),
    path: { account_id: account.data.id },
    body: { member_id: member.data.id, confirmed_out_of_band: true, send_link_mail: true },
    throwOnError: true,
  });
}
