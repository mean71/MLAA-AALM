import { QueryClientProvider, focusManager } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { AxiosError, AxiosHeaders, type AxiosAdapter } from 'axios';
import { createRoutesStub } from 'react-router';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { client } from '../../shared/api/client';
import { createQueryClient } from '../../shared/api/query-client';
import AuthLayout from './auth-layout';

const originalAdapter = client.defaults.adapter;
let meCalls = 0;
let release: Array<() => void> = [];
let hold = false;
/** 운영 고지의 상태 페이지 주소 — 없으면 고지 문서 조회도 401로 답한다 */
let statusUrl: string | null = null;

/** 로그인 전 — 내 계정 조회는 401이다. hold면 답을 붙잡아 「다시 읽는 중」을 만든다 */
const adapter: AxiosAdapter = (config) => {
  if (statusUrl && (config.url ?? '').startsWith('/api/v1/public/legal-documents')) {
    return Promise.resolve({
      status: 200,
      statusText: '',
      headers: {},
      config,
      data: { kind: '운영 고지', version: 1, body: '운영 고지 본문', status_page_url: statusUrl },
    });
  }
  meCalls += 1;
  const reject = () =>
    Promise.reject(
      new AxiosError('로그인 필요', 'ERR_BAD_REQUEST', config, null, {
        status: 401,
        statusText: '',
        data: {},
        headers: new AxiosHeaders(),
        config,
      }),
    );
  if (!hold) {
    return reject();
  }
  return new Promise((resolve, rejectPromise) => {
    release.push(() =>
      reject()
        .catch(rejectPromise)
        .then(resolve as never),
    );
  });
};

beforeEach(() => {
  meCalls = 0;
  release = [];
  hold = false;
  statusUrl = null;
  client.defaults.adapter = adapter;
});

afterEach(() => {
  client.defaults.adapter = originalAdapter;
  focusManager.setFocused(undefined);
});

function Form() {
  return <input aria-label="조직 이름" defaultValue="" />;
}

test('창에 초점이 돌아와 세션을 다시 읽어도 가입 양식에 넣던 값이 남는다', async () => {
  const Stub = createRoutesStub([
    { path: '/', Component: AuthLayout, children: [{ path: 'signup', Component: Form }] },
  ]);
  render(
    <QueryClientProvider client={createQueryClient()}>
      <Stub initialEntries={['/signup']} />
    </QueryClientProvider>,
  );
  const input = await screen.findByLabelText('조직 이름');
  fireEvent.change(input, { target: { value: '하람 공방' } });

  // 다른 창에 갔다 돌아온다 — 내 계정 조회를 다시 읽고, 답이 올 때까지 붙잡는다
  hold = true;
  const before = meCalls;
  act(() => {
    focusManager.setFocused(false);
    focusManager.setFocused(true);
  });
  await waitFor(() => expect(meCalls).toBeGreaterThan(before));

  // 다시 읽는 동안에도 화면이 「불러오는 중」으로 바뀌지 않고, 같은 칸에 값이 그대로 있다
  expect(screen.queryByText('불러오는 중…')).not.toBeInTheDocument();
  expect(screen.getByLabelText('조직 이름')).toBe(input);
  expect(input).toHaveValue('하람 공방');

  await act(async () => {
    release.forEach((go) => go());
    await Promise.resolve();
  });
  expect(screen.getByLabelText('조직 이름')).toBe(input);
  expect(input).toHaveValue('하람 공방');
});

function renderAt(entry: string) {
  const Stub = createRoutesStub([
    {
      path: '/',
      Component: AuthLayout,
      children: ['login', 'signup', 'activate'].map((path) => ({ path, Component: Form })),
    },
  ]);
  render(
    <QueryClientProvider client={createQueryClient()}>
      <Stub initialEntries={[entry]} />
    </QueryClientProvider>,
  );
}

test.each(['/login', '/signup', '/activate'])(
  '%s — 옆 판에 서비스 한 줄 소개와 패스키 안내, 바닥에 이용약관 · 개인정보 처리방침이 있다',
  async (entry) => {
    renderAt(entry);
    await screen.findByLabelText('조직 이름');

    expect(
      screen.getByText('사람은 목표를, AI는 구현을. 그 사이의 모든 기록은 MLAA가.'),
    ).toBeInTheDocument();
    expect(screen.getByText(/비밀번호가 없습니다/)).toBeInTheDocument();
    const foot = screen.getByRole('navigation', { name: '서비스 정보' });
    expect(within(foot).getByRole('link', { name: '이용약관' })).toHaveAttribute('href', '/terms');
    expect(within(foot).getByRole('link', { name: '개인정보 처리방침' })).toHaveAttribute(
      'href',
      '/privacy',
    );
    // 운영 고지에 상태 주소가 없으면 서비스 상태 링크는 보이지 않는다
    expect(within(foot).queryByRole('link', { name: /서비스 상태/ })).toBeNull();
  },
);

test('운영 고지에 상태 페이지 주소가 있으면 바닥에 서비스 상태 링크가 새 창으로 보인다', async () => {
  statusUrl = 'https://status.example.org';
  renderAt('/signup');
  await screen.findByLabelText('조직 이름');

  const foot = screen.getByRole('navigation', { name: '서비스 정보' });
  const status = await within(foot).findByRole('link', { name: /서비스 상태/ });
  expect(status).toHaveAttribute('href', 'https://status.example.org');
  expect(status).toHaveAttribute('target', '_blank');
  expect(status).toHaveAttribute('data-design-id', 'foot:ft-status');
});

test('로그인한 채 활성화 링크를 열면 대시보드로 보내지 않고, 로그아웃하면 같은 주소에서 첫 접속을 잇는다', async () => {
  let signedIn = true;
  let loggedOut = false;
  client.defaults.adapter = (config) => {
    const url = config.url ?? '';
    if (config.method === 'delete' && url.startsWith('/api/v1/auth/sessions/current')) {
      signedIn = false;
      loggedOut = true;
      return Promise.resolve({ status: 204, statusText: '', headers: {}, config, data: '' });
    }
    if (url.startsWith('/api/v1/me') && signedIn)
      return Promise.resolve({
        status: 200,
        statusText: '',
        headers: {},
        config,
        data: { id: 'acc-owner', kind: '소유자', member_name: '정하람' },
      });
    return adapter(config);
  };
  const Stub = createRoutesStub([
    {
      path: '/',
      Component: AuthLayout,
      children: [{ id: 'PG-AUTH-03', path: 'activate', Component: () => <p>첫 접속 화면</p> }],
    },
  ]);
  render(
    <QueryClientProvider client={createQueryClient()}>
      <Stub initialEntries={['/activate']} />
    </QueryClientProvider>,
  );
  expect(await screen.findByRole('heading', { name: '이미 로그인해 있습니다' })).toBeVisible();
  expect(screen.queryByText('첫 접속 화면')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '로그아웃하고 계속' }));
  expect(await screen.findByText('첫 접속 화면')).toBeVisible();
  expect(loggedOut).toBe(true);
});
