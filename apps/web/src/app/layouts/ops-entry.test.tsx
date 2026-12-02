import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import { type AxiosAdapter } from 'axios';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, expect, test } from 'vitest';
import OpsEntryRoute from '../../pages/foundation/admin/pg-adm-00.route';
import DashboardRoute from '../../pages/overview/pg-home-01.route';
import NotFoundRoute from '../../pages/shared/pg-com-20.route';
import { client } from '../../shared/api/client';
import { createQueryClient } from '../../shared/api/query-client';
import { ThemeProvider } from '../../shared/theme/theme-provider';
import AppShell from './app-shell';

// 서비스 관리 입구 — 서비스 관리자 계정은 로그인 뒤 첫 주소에서 입구로 가고, 조직 화면의 메뉴 · 프로젝트 목록을 보지 않는다.
// 다른 계정 종류가 입구 주소로 오면 없는 주소와 같은 화면을 본다.

const ADMIN = {
  id: '019ac0de-0000-7000-8000-000000000011',
  kind: '서비스 관리자',
  member_name: '운영 담당',
  org_name: 'MLAA 운영',
} as const;
const OWNER = {
  id: '019ac0de-0000-7000-8000-000000000001',
  kind: '소유자',
  member_name: '정하람',
  org_name: '하람 공방',
} as const;

const originalAdapter = client.defaults.adapter;
let me: typeof ADMIN | typeof OWNER = ADMIN;
let calls: string[] = [];
/** 서비스 관리자 계정의 서비스 범위 행위 */
let serviceActions: string[] = ['P-OP-INVITE', 'P-OP-SERVICE-CONTROL'];

const adapter: AxiosAdapter = (config) => {
  const [path] = (config.url ?? '').split('?');
  calls.push(`${config.method} ${path}`);
  const ok = (data: unknown) =>
    Promise.resolve({ status: 200, statusText: 'OK', data, headers: {}, config });
  if (path === '/api/v1/me') {
    return ok(me);
  }
  if (path === '/api/v1/me/permissions') {
    return me.kind === '서비스 관리자'
      ? ok({ scope_kind: '서비스', authz_version: 1, actions: serviceActions })
      : ok({ scope_kind: '조직', authz_version: 1, actions: ['P-ACCOUNT-ISSUE', 'P-PROJECT'] });
  }
  return ok({ items: [], total: 0, page: 1, size: 50 });
};

beforeEach(() => {
  me = ADMIN;
  serviceActions = ['P-OP-INVITE', 'P-OP-SERVICE-CONTROL'];
  calls = [];
  window.localStorage.clear();
  client.defaults.adapter = adapter;
});

afterEach(() => {
  client.defaults.adapter = originalAdapter;
});

function open(at: string) {
  const router = createMemoryRouter(
    [
      {
        Component: AppShell,
        children: [
          { index: true, id: 'PG-HOME-01', Component: DashboardRoute },
          { path: 'ops', id: 'PG-ADM-00', Component: OpsEntryRoute },
          { path: 'ops/invitations', id: 'PG-ADM-01', Component: () => <h1>운영 제어 화면</h1> },
          { path: '*', id: 'PG-COM-20', Component: NotFoundRoute },
        ],
      },
    ],
    { initialEntries: [at] },
  );
  render(
    <QueryClientProvider client={createQueryClient()}>
      <ThemeProvider>
        <RouterProvider router={router} />
      </ThemeProvider>
    </QueryClientProvider>,
  );
  return router;
}

const menuLinks = () =>
  Array.from(screen.getByRole('navigation', { name: '왼쪽 메뉴' }).querySelectorAll('a'), (a) =>
    a.getAttribute('href'),
  );

test('서비스 관리자 계정은 첫 주소에서 입구를 거쳐 들어갈 수 있는 첫 서비스 관리 화면으로 간다 — 프로젝트 목록 · 조직 메뉴를 보지 않는다', async () => {
  const router = open('/');

  expect(
    await screen.findByRole('heading', { name: '운영 제어 화면' }, { timeout: 5000 }),
  ).toBeInTheDocument();
  expect(router.state.location.pathname).toBe('/ops/invitations');
  await waitFor(() => expect(menuLinks()).toEqual(['/ops', '/ops/invitations']));
  expect(calls).not.toContain('get /api/v1/projects');
});

test('서비스 범위 할당이 허용한 행위가 없으면 입구에 빈 메뉴 안내와 준비 중인 화면 이름만 보인다', async () => {
  serviceActions = [];
  const router = open('/ops');

  expect(
    await screen.findByRole(
      'heading',
      { name: '들어갈 수 있는 메뉴가 없습니다' },
      { timeout: 5000 },
    ),
  ).toBeInTheDocument();
  expect(router.state.location.pathname).toBe('/ops');
  expect(screen.getByText('역할을 받으면 여기에 메뉴가 보입니다.')).toBeInTheDocument();
  const planned = screen.getByRole('region', { name: '준비 중인 화면' });
  expect(planned.querySelectorAll('a, button')).toHaveLength(0);
  await waitFor(() => expect(menuLinks()).toEqual(['/ops']));
});

test('조직의 계정이 입구 주소로 오면 없는 주소와 같은 화면을 본다 — 메뉴에 서비스 관리가 없다', async () => {
  me = OWNER;
  open('/ops');

  expect(await screen.findByRole('heading', { name: '찾는 화면이 없습니다' })).toBeInTheDocument();
  await waitFor(() => expect(menuLinks()).toEqual(['/', '/org/users', '/org/audit']));
});

test('서비스 관리자 계정이 없는 주소로 와도 메뉴는 서비스 관리의 것이다', async () => {
  open('/org/users');

  expect(await screen.findByRole('heading', { name: '찾는 화면이 없습니다' })).toBeInTheDocument();
  // 없음 화면은 세션을 읽는 동안에도 뜬다 — 계정을 읽고 나면 메뉴가 서비스 관리의 것으로 정해진다
  await waitFor(() => expect(menuLinks()).toEqual(['/ops', '/ops/invitations']));
});
