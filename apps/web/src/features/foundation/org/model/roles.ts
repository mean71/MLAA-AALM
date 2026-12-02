import type { ActionItem, GetOrgRolesResponse } from '../../../../shared/api/generated/types.gen';

export type RoleRow = GetOrgRolesResponse['items'][number];
export type ScopeKind = '조직' | '프로젝트';
export type Column = 'allowed' | 'grantable';

/** 권한 설정에 보일 역할 — 서비스 관리자 역할(운영 조직 전용)과 주인 · 서비스 갈래 밖은 모두 */
export function visibleRoles(rows: readonly RoleRow[] | undefined): RoleRow[] {
  return (rows ?? []).filter((row) => row.role_class !== '서비스' && row.scope !== '서비스');
}

/** 역할의 범위 종류 — 서버가 계산한 값, 섞인 옛 역할은 null */
export function roleScope(row: RoleRow): ScopeKind | null {
  const scope = row.scope_kind ?? row.scope;
  return scope === '조직' || scope === '프로젝트' ? scope : null;
}

/** 묶음 하나 — 이름과 그 묶음의 세부 권한(차례대로) */
export interface ActionGroup {
  name: string;
  actions: ActionItem[];
}

/** 고른 범위 종류에 담길 수 있는 세부 권한을 묶음별로 — 묶음 차례 = 묶음 안 가장 작은 차례 */
export function groupsFor(
  catalog: readonly ActionItem[],
  scope: ScopeKind,
  column: Column | 'any' = 'any',
): ActionGroup[] {
  const groups = new Map<string, ActionItem[]>();
  for (const action of [...catalog].sort((a, b) => (a.order ?? 999) - (b.order ?? 999))) {
    if (!action.assignable || !action.group) {
      continue;
    }
    // 할 수 있음은 그 범위 종류에 담길 수 있는 것만. 남에게 줄 수 있음은 조직 역할이면 프로젝트 행위도 준다
    const fits = action.scope_kinds.includes(scope) || (column !== 'allowed' && scope === '조직');
    if (!fits) {
      continue;
    }
    groups.set(action.group, [...(groups.get(action.group) ?? []), action]);
  }
  return [...groups].map(([name, actions]) => ({ name, actions }));
}

/** 세부 권한 표의 한 칸을 켜고 끈다 — 따름: 켜면 요구하는 칸도 켜고, 끄면 그것을 요구하는 칸도 끈다 */
export function toggle(
  catalog: readonly ActionItem[],
  current: ReadonlySet<string>,
  actionId: string,
  on: boolean,
): { next: Set<string>; also: string[] } {
  const next = new Set(current);
  const also: string[] = [];
  const byId = new Map(catalog.map((action) => [action.id, action]));
  if (on) {
    const stack = [actionId];
    while (stack.length) {
      const id = stack.pop() ?? '';
      if (next.has(id)) {
        continue;
      }
      next.add(id);
      if (id !== actionId) {
        also.push(id);
      }
      stack.push(...(byId.get(id)?.requires ?? []));
    }
  } else {
    next.delete(actionId);
    let changed = true;
    while (changed) {
      changed = false;
      for (const id of [...next]) {
        if ((byId.get(id)?.requires ?? []).some((need) => !next.has(need))) {
          next.delete(id);
          also.push(id);
          changed = true;
        }
      }
    }
  }
  return { next, also };
}

/** 끄면 함께 꺼지는 칸 — 끄기 전에 몇 개인지 묻는다 */
export function dependents(
  catalog: readonly ActionItem[],
  current: ReadonlySet<string>,
  actionId: string,
): string[] {
  return toggle(catalog, current, actionId, false).also;
}

/** 지금 버전과 편집 중인 칸의 차이 — 「할 수 있음 +2 −1」 */
export function diff(before: ReadonlySet<string>, after: ReadonlySet<string>) {
  return {
    added: [...after].filter((id) => !before.has(id)),
    removed: [...before].filter((id) => !after.has(id)),
  };
}

/** 이 칸을 켤 수 없는 까닭 — 승인 행위는 승인 역할에서만 할 수 있음에, 남에게 줄 수 있음에는 늘 담지 않는다 */
export function blockedReason(
  action: ActionItem,
  column: Column,
  roleClass: '일반' | '승인 전용',
): 'approval-only' | 'approval-give' | null {
  if (action.class !== '승인') {
    return null;
  }
  if (column === 'grantable') {
    return 'approval-give';
  }
  return roleClass === '승인 전용' ? null : 'approval-only';
}

/** 제품 기본 역할을 복사해 만들 때의 이름 — 「… 사본」, 겹치면 번호를 붙인다 */
export function copyName(name: string, taken: readonly string[]): string {
  const used = new Set(taken.map((item) => item.trim().toLowerCase()));
  let candidate = `${name} 사본`;
  for (let n = 2; used.has(candidate.toLowerCase()); n += 1) {
    candidate = `${name} 사본 ${n}`;
  }
  return candidate;
}

/** 이름이 겹치는가 — 보관하지 않은 역할의 지금 이름과(앞뒤 빈칸 · 대소문자 무시) */
export function nameTaken(name: string, roles: readonly RoleRow[], exceptId: string | null) {
  const key = name.trim().toLowerCase();
  return roles.some(
    (role) => role.id !== exceptId && !role.archived_at && role.name.trim().toLowerCase() === key,
  );
}
