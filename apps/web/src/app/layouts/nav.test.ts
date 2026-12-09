import { describe, expect, it } from 'vitest';
import { APP_NAV, OPS_NAV, PROJECT_NAV, crumbs, fillPath, shellNav, visibleNav } from './nav';

describe('메뉴 주소와 지금 위치', () => {
  it('주소의 자리를 채운다', () => {
    expect(fillPath('/projects/:projectId', { projectId: 'p 1' })).toBe('/projects/p%201');
    expect(fillPath('/', {})).toBe('/');
  });

  it('화면 이름이 있는 라우트만 단이 된다', () => {
    expect(
      crumbs([
        { id: 'root', pathname: '/' },
        { id: 'PG-COM-10--scope', pathname: '/projects/p1' },
        { id: 'PG-REQ-01', pathname: '/projects/p1/requirements' },
      ]),
    ).toEqual([
      { id: 'PG-REQ-01', label: 'page.requirements.title', to: '/projects/p1/requirements' },
    ]);
  });

  it('사용자 상세는 사용자 관리 아래 단이다 — 위 단은 누를 수 있는 목록', () => {
    expect(
      crumbs([
        { id: 'root', pathname: '/' },
        { id: 'PG-ORG-02', pathname: '/org/users/a1' },
      ]),
    ).toEqual([
      { id: 'PG-ORG-01', label: 'page.orgUsers.title', to: '/org/users' },
      { id: 'PG-ORG-02', label: 'page.orgUser.title', to: '/org/users/a1' },
    ]);
  });

  it('모르는 라우트뿐이면 비운다 — 없음 화면에서는 지금 위치를 그리지 않는다', () => {
    expect(crumbs([{ id: 'PG-COM-20', pathname: '/nowhere' }])).toEqual([]);
  });
});

describe('권한에 맞춘 메뉴', () => {
  const ids = (tree: ReturnType<typeof visibleNav>) =>
    tree.groups.flatMap((group) => group.items.map((item) => item.id));

  it('조직 관리 행위가 없는 계정에는 조직 관리 묶음을 보이지 않는다', () => {
    const tree = visibleNav(APP_NAV, ['P-PROJECT']);
    expect(tree.top.id).toBe('PG-HOME-01');
    expect(ids(tree)).toEqual([]);
  });

  it('계정 발급 권한이 있으면 사용자 관리 · 감사 로그가 보인다', () => {
    expect(ids(visibleNav(APP_NAV, ['P-ACCOUNT-ISSUE']))).toEqual(['PG-ORG-01', 'PG-ORG-07']);
  });

  it('감사 보기만 있으면 감사 로그만 보인다', () => {
    expect(ids(visibleNav(APP_NAV, ['P-VIEW-META']))).toEqual(['PG-ORG-07']);
  });

  it('프로젝트 메뉴는 그 프로젝트의 권한으로 거른다 — 감사 메타 보기만 있으면 이력만', () => {
    expect(ids(visibleNav(PROJECT_NAV, ['P-VIEW-META']))).toEqual(['PG-PRJ-02']);
    expect(ids(visibleNav(PROJECT_NAV, ['P-VIEW-CONTENT']))).toEqual([
      'PG-REQ-01',
      'PG-DEC-01',
      'PG-SCH-01',
      'PG-DSN-01',
      'PG-DSN-40',
      'PG-DSN-41',
      'PG-DSN-11',
      'PG-DSN-30',
      'PG-DSN-27',
      'PG-CHG-01',
      'PG-CHG-04',
    ]);
  });

  it('서비스 관리자 계정의 메뉴는 서비스 관리의 것뿐이다 — 조직 범위의 행위로는 서비스 관리 메뉴가 열리지 않는다', () => {
    const tree = shellNav(true, ['P-ACCOUNT-ISSUE', 'P-VIEW-META']);
    expect(tree.top).toMatchObject({ id: 'PG-ADM-00', to: '/ops' });
    expect(ids(tree)).toEqual([]);
  });

  it('서비스 범위 할당이 허용한 행위로 서비스 관리 메뉴를 거른다', () => {
    expect(ids(shellNav(true, ['P-OP-SERVICE-CONTROL']))).toEqual(['PG-ADM-01']);
    expect(ids(shellNav(true, ['P-OP-INVITE']))).toEqual(['PG-ADM-01']);
    expect(ids(shellNav(true, []))).toEqual([]);
    expect(shellNav(true, null)).toBe(OPS_NAV);
  });

  it('그 밖의 계정의 메뉴에는 서비스 관리가 없다', () => {
    const tree = shellNav(false, ['P-ACCOUNT-ISSUE']);
    expect(tree.top.id).toBe('PG-HOME-01');
    expect(ids(tree)).toEqual(['PG-ORG-01', 'PG-ORG-07']);
  });

  it('프로젝트를 연 동안 맨 위 자리는 그 프로젝트의 대시보드다', () => {
    expect(PROJECT_NAV.top).toMatchObject({
      id: 'PG-PRJ-01',
      to: '/projects/:projectId',
      exact: true,
    });
    expect(fillPath(PROJECT_NAV.top.to, { projectId: 'p1' })).toBe('/projects/p1');
  });

  it('권한을 아직 모르면 메뉴를 그대로 둔다', () => {
    expect(visibleNav(APP_NAV, null)).toBe(APP_NAV);
  });

  it('메뉴 줄 둘이 같은 화면 · 같은 주소를 열지 않는다 — 맨 위 줄도 따로 된 화면이다', () => {
    for (const tree of [APP_NAV, PROJECT_NAV, OPS_NAV]) {
      const items = [tree.top, ...tree.groups.flatMap((g) => g.items), tree.bottom].filter(
        (item) => item !== null,
      );
      expect(new Set(items.map((item) => item.to)).size).toBe(items.length);
      expect(new Set(items.map((item) => item.id)).size).toBe(items.length);
    }
    expect(OPS_NAV.top).toMatchObject({ id: 'PG-ADM-00', label: 'nav.ops', to: '/ops' });
  });
});
