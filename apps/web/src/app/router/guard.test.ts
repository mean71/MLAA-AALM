import { describe, expect, it } from 'vitest';
import { decideRoute, loginPath, nextPath, routeAccess, signedOutPath } from './guard';

describe('로그인하지 않은 사람이 갈 곳', () => {
  it('첫 주소로 오면 서비스 소개로 보낸다', () => {
    expect(signedOutPath({ pathname: '/', search: '' })).toBe('/about');
  });
  it('검색어가 붙은 첫 주소와 다른 보호 주소는 로그인으로 보내고 돌아올 주소를 싣는다', () => {
    expect(signedOutPath({ pathname: '/', search: '?x=1' })).toBe('/login?next=%2F%3Fx%3D1');
    expect(signedOutPath({ pathname: '/projects/1', search: '' })).toBe(
      '/login?next=%2Fprojects%2F1',
    );
  });
  it('공개 화면은 세션을 확인하는 동안에도 그린다', () => {
    expect(decideRoute(routeAccess([{ id: 'PG-PUB-01' }], 'signed-in'), 'loading')).toBe('render');
  });
});

describe('가드 판정', () => {
  it('세션을 확인하는 동안에는 기다린다', () => {
    expect(decideRoute('signed-in', 'loading')).toBe('wait');
    expect(decideRoute('pre-auth', 'loading')).toBe('wait');
  });

  it('로그인 전 화면에 로그인한 사람이 오면 대시보드로 보낸다', () => {
    expect(decideRoute('pre-auth', 'signed-in')).toBe('to-home');
    expect(decideRoute('pre-auth', 'signed-out')).toBe('render');
  });

  it('세션을 확인하지 못해도 로그인 전 화면은 연다', () => {
    expect(decideRoute('pre-auth', 'error')).toBe('render');
  });

  it('로그인이 필요한 화면에 로그인 안 한 사람이 오면 로그인으로 보낸다', () => {
    expect(decideRoute('signed-in', 'signed-out')).toBe('to-login');
    expect(decideRoute(['P-VIEW-CONTENT'], 'signed-out')).toBe('to-login');
  });

  it('행위가 붙은 화면도 로그인했으면 그린다 — 볼 권한은 서버가 판정한다', () => {
    expect(decideRoute(['P-VIEW-CONTENT'], 'signed-in')).toBe('render');
  });

  it('세션을 확인하지 못하면 오류 상태를 보인다', () => {
    expect(decideRoute('signed-in', 'error')).toBe('error');
  });
});

describe('로그인 뒤 돌아갈 주소', () => {
  it('원래 주소를 싣는다 — 대시보드면 싣지 않는다', () => {
    expect(loginPath({ pathname: '/projects/p1', search: '?panel=x' })).toBe(
      '/login?next=%2Fprojects%2Fp1%3Fpanel%3Dx',
    );
    expect(loginPath({ pathname: '/', search: '' })).toBe('/login');
  });

  it('이 앱 안의 경로만 받는다', () => {
    expect(nextPath('?next=%2Fprojects%2Fp1')).toBe('/projects/p1');
    expect(nextPath('?next=https%3A%2F%2Fexample.com')).toBe('/');
    expect(nextPath('?next=%2F%2Fexample.com')).toBe('/');
    expect(nextPath('?next=%2F%5Cexample.com')).toBe('/');
    expect(nextPath('')).toBe('/');
  });

  it('로그인 전 화면으로는 돌아가지 않는다', () => {
    expect(nextPath('?next=%2Flogin')).toBe('/');
    expect(nextPath('?next=%2Fsignup')).toBe('/');
  });
});

describe('생성 접근 표 연결', () => {
  it('중첩 경로의 마지막 화면 접근을 읽는다', () => {
    expect(
      routeAccess([{ id: 'layout' }, { id: 'PG-REQ-01' }, { id: 'PG-PRJ-02' }], 'signed-in'),
    ).toEqual(['P-VIEW-META']);
  });
  it('화면 번호가 없는 시험·외곽 경로는 틀의 조건을 쓴다', () => {
    expect(routeAccess([{ id: 'unknown' }], 'pre-auth')).toBe('pre-auth');
  });
  it('공용 없음 화면은 세션 확인 중에도 접근 가능하다', () => {
    expect(decideRoute(routeAccess([{ id: 'PG-COM-20' }], 'signed-in'), 'loading')).toBe('render');
  });
});
