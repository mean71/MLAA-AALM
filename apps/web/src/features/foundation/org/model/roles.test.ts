import { describe, expect, it } from 'vitest';

import type { ActionItem } from '../../../../shared/api/generated/types.gen';
import {
  blockedReason,
  copyName,
  dependents,
  diff,
  groupsFor,
  nameTaken,
  toggle,
  visibleRoles,
  type RoleRow,
} from './roles';

const action = (
  id: string,
  order: number,
  group: string,
  scopes: Array<'조직' | '프로젝트'>,
  requires: string[] = [],
  cls: ActionItem['class'] = '일반',
): ActionItem => ({
  id,
  name: `${id} 이름`,
  summary: `${id} 풀이`,
  group,
  order,
  class: cls,
  scope_kinds: scopes,
  requires,
  assignable: true,
  agent_ok: false,
});

const CATALOG: ActionItem[] = [
  action('P-VIEW-META', 1, '프로젝트 보기', ['조직', '프로젝트']),
  action('P-VIEW-CONTENT', 2, '프로젝트 보기', ['조직', '프로젝트']),
  action('P-REQ', 3, '요구와 결정', ['프로젝트'], ['P-VIEW-CONTENT']),
  action('P-BASELINE-CHANGE', 10, '승인과 판단', ['프로젝트'], [], '승인'),
  action('P-TEAM-WRITE', 27, '계정과 구성원', ['조직'], ['P-VIEW-META']),
];

describe('권한 설정 — 세부 권한 계산', () => {
  it('켜면 따름이 함께 켜지고, 끄면 그것을 요구하는 칸이 함께 꺼진다', () => {
    const on = toggle(CATALOG, new Set(), 'P-REQ', true);
    expect([...on.next].sort()).toEqual(['P-REQ', 'P-VIEW-CONTENT']);
    expect(on.also).toEqual(['P-VIEW-CONTENT']);
    expect(dependents(CATALOG, on.next, 'P-VIEW-CONTENT')).toEqual(['P-REQ']);
    const off = toggle(CATALOG, on.next, 'P-VIEW-CONTENT', false);
    expect(off.next.size).toBe(0);
  });

  it('묶음은 차례대로, 할 수 있음은 범위 종류에 담길 수 있는 것만', () => {
    expect(groupsFor(CATALOG, '프로젝트', 'allowed').map((group) => group.name)).toEqual([
      '프로젝트 보기',
      '요구와 결정',
      '승인과 판단',
    ]);
    // 조직 역할의 남에게 줄 수 있음은 프로젝트 행위도 준다
    expect(groupsFor(CATALOG, '조직', 'any').flatMap((group) => group.actions).length).toBe(5);
    expect(groupsFor(CATALOG, '조직', 'allowed').flatMap((group) => group.actions).length).toBe(3);
  });

  it('승인 행위는 승인 역할의 할 수 있음에만', () => {
    const approve = CATALOG[3];
    expect(blockedReason(approve, 'allowed', '일반')).toBe('approval-only');
    expect(blockedReason(approve, 'allowed', '승인 전용')).toBeNull();
    expect(blockedReason(approve, 'grantable', '승인 전용')).toBe('approval-give');
    expect(blockedReason(CATALOG[2], 'allowed', '일반')).toBeNull();
  });

  it('바뀐 수 · 복사 이름 · 이름 겹침 · 서비스 역할 숨김', () => {
    expect(diff(new Set(['a', 'b']), new Set(['b', 'c']))).toEqual({
      added: ['c'],
      removed: ['a'],
    });
    expect(copyName('편집자', ['편집자', '편집자 사본'])).toBe('편집자 사본 2');
    const roles = [
      { id: '1', name: '편집자', role_class: '일반', scope: '프로젝트', actions: [] },
      { id: '2', name: '서비스 관리자', role_class: '서비스', scope: '서비스', actions: [] },
      {
        id: '3',
        name: '옛 역할',
        role_class: '일반',
        scope: '조직',
        actions: [],
        archived_at: 'x',
      },
    ] as unknown as RoleRow[];
    expect(nameTaken(' 편집자 ', roles, null)).toBe(true);
    expect(nameTaken('편집자', roles, '1')).toBe(false);
    expect(nameTaken('옛 역할', roles, null)).toBe(false);
    expect(visibleRoles(roles).map((role) => role.id)).toEqual(['1', '3']);
  });
});
