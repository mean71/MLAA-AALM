import { QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import {
  AxiosError,
  AxiosHeaders,
  type AxiosAdapter,
  type InternalAxiosRequestConfig,
} from 'axios';
import { Outlet, RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { LoginPage } from '../../features/foundation/auth';
import { client } from '../../shared/api/client';
import { createQueryClient } from '../../shared/api/query-client';
import { ThemeProvider } from '../../shared/theme/theme-provider';
import { SessionBootstrap } from '../providers/session-bootstrap';
import AppShell from './app-shell';
import AuthLayout from './auth-layout';

// 로그인 직후 왼쪽 메뉴를 눌렀는데 첫 화면에 머무는 증상의 재현.
// - 세션을 다시 읽는 도중의 누름: 누름을 잃지 않는다(세션 확정이 이동을 덮지 않는다)
// - 화면 코드가 늦게 오는 동안: 주소와 화면이 앞 화면에 머문다 → 코드가 오면 누른 화면으로 간다
// 흐름 시험의 5초 넘김은 뒤의 경우(바쁜 PC에서 화면 코드 읽기가 늦음)와 같은 모양이다.

const ME = {
  id: '019ac0de-0000-7000-8000-000000000001',
  kind: '소유자',
  member_name: '정하람',
  email: 'haram@example.com',
  org_id: '019ac0de-0000-7000-8000-0000000000aa',
  org_name: '하람 공방',
} as const;

const originalAdapter = client.defaults.adapter;
const originalCredentials = Object.getOwnPropertyDescriptor(navigator, 'credentials');
let signedIn = false;
/** 로그인한 뒤 내 계정 조회를 붙잡는다(첫 조회는 로그인 처리가 읽으므로 그대로 답한다) */
let holdAfterLogin = false;
let meAfterLogin = 0;
let held: Array<() => void> = [];

function ok(config: InternalAxiosRequestConfig, data: unknown) {
  return Promise.resolve({ status: 200, statusText: 'OK', data, headers: {}, config });
}

const adapter: AxiosAdapter = (config) => {
  const key = `${config.method} ${config.url}`;
  if (key === 'post /api/v1/auth/sessions/options') {
    return ok(config, {
      ceremony_id: 'c-1',
      public_key: { challenge: 'AQIDBA', rpId: 'localhost' },
    });
  }
  if (key === 'post /api/v1/auth/sessions') {
    signedIn = true;
    return ok(config, {});
  }
  if (key === 'get /api/v1/me') {
    if (!signedIn) {
      return Promise.reject(
        new AxiosError('로그인 필요', 'ERR_BAD_REQUEST', config, null, {
          status: 401,
          statusText: '',
          data: {},
          headers: new AxiosHeaders(),
          config,
        }),
      );
    }
    meAfterLogin += 1;
    if (holdAfterLogin && meAfterLogin > 1) {
      return new Promise((resolve) => held.push(() => resolve(ok(config, ME) as never)));
    }
    return ok(config, ME);
  }
  return ok(config, { items: [], total: 0, page: 1, size: 25 });
};

beforeEach(() => {
  signedIn = false;
  holdAfterLogin = false;
  meAfterLogin = 0;
  held = [];
  window.localStorage.clear();
  client.defaults.adapter = adapter;
  const bytes = () => new Uint8Array([1, 2, 3, 4]).buffer;
  Object.defineProperty(navigator, 'credentials', {
    configurable: true,
    value: {
      get: async () => ({
        id: 'AQIDBA',
        rawId: bytes(),
        type: 'public-key',
        authenticatorAttachment: null,
        response: {
          clientDataJSON: bytes(),
          authenticatorData: bytes(),
          signature: bytes(),
          userHandle: null,
        },
        getClientExtensionResults: () => ({}),
      }),
    },
  });
});

afterEach(() => {
  client.defaults.adapter = originalAdapter;
  if (originalCredentials) {
    Object.defineProperty(navigator, 'credentials', originalCredentials);
  } else {
    delete (navigator as { credentials?: unknown }).credentials;
  }
});

/** 사용자 관리 화면의 코드 — gate가 풀릴 때 온다(화면 코드 나눠 읽기) */
function setup(gate: Promise<void>) {
  const router = createMemoryRouter(
    [
      {
        Component: () => (
          <SessionBootstrap>
            <Outlet />
          </SessionBootstrap>
        ),
        children: [
          {
            Component: AuthLayout,
            children: [{ path: 'login', id: 'PG-AUTH-01', Component: LoginPage }],
          },
          {
            Component: AppShell,
            children: [
              { index: true, id: 'PG-HOME-01', Component: () => <h1>프로젝트 목록</h1> },
              {
                path: 'org/users',
                id: 'PG-ORG-01',
                lazy: async () => {
                  await gate;
                  return { Component: () => <h1>사용자 관리 화면</h1> };
                },
              },
            ],
          },
        ],
      },
    ],
    { initialEntries: ['/login'] },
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

async function loginToDashboard() {
  (await screen.findByRole('button', { name: '패스키로 로그인' })).click();
  expect(await screen.findByRole('heading', { name: '프로젝트 목록' })).toBeInTheDocument();
  return screen.getByRole('navigation', { name: '왼쪽 메뉴' });
}

test('로그인 직후 세션을 다시 읽는 도중에 메뉴를 눌러도 그 화면으로 간다', async () => {
  holdAfterLogin = true;
  const router = setup(Promise.resolve());

  const menu = await loginToDashboard();
  // 틀이 붙으며 내 계정을 다시 읽는 중이다 — 그 답이 오기 전에 누른다
  await waitFor(() => expect(held.length).toBeGreaterThan(0));
  menu.querySelector<HTMLAnchorElement>('a[href="/org/users"]')!.click();

  expect(await screen.findByRole('heading', { name: '사용자 관리 화면' })).toBeInTheDocument();
  await act(async () => held.splice(0).forEach((release) => release()));
  expect(router.state.location.pathname).toBe('/org/users');
  expect(screen.getByRole('heading', { name: '사용자 관리 화면' })).toBeInTheDocument();
});

test('화면 코드가 늦게 오면 누른 뒤에도 첫 화면에 머물다가, 오면 누른 화면으로 간다', async () => {
  holdAfterLogin = true;
  let arrive = () => {};
  const router = setup(new Promise<void>((resolve) => (arrive = resolve)));

  const menu = await loginToDashboard();
  menu.querySelector<HTMLAnchorElement>('a[href="/org/users"]')!.click();

  // 증상과 같은 모양 — 주소와 화면이 첫 화면 그대로다(누름은 기다리는 중)
  await waitFor(() => expect(router.state.navigation.state).toBe('loading'));
  expect(router.state.location.pathname).toBe('/');
  expect(screen.getByRole('heading', { name: '프로젝트 목록' })).toBeInTheDocument();

  // 그 사이 세션 다시 읽기가 끝나도 누름을 덮지 않는다
  await act(async () => held.splice(0).forEach((release) => release()));
  expect(router.state.navigation.location?.pathname).toBe('/org/users');

  await act(async () => arrive());
  expect(await screen.findByRole('heading', { name: '사용자 관리 화면' })).toBeInTheDocument();
  expect(router.state.location.pathname).toBe('/org/users');
});
