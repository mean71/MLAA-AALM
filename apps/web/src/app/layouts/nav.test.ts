import { describe, expect, it } from 'vitest';
import { crumbs, fillPath } from './nav';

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
