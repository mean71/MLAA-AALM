import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import { AxiosError, AxiosHeaders, type AxiosAdapter } from 'axios';
import { createRoutesStub } from 'react-router';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { client } from '../../shared/api/client';
import { createQueryClient } from '../../shared/api/query-client';
import { ThemeProvider } from '../../shared/theme/theme-provider';
import { SessionBootstrap } from '../providers/session-bootstrap';
import { APP_NAV } from './nav';
import { ShellFrame } from './shell-frame';

/** 계약 모양의 대역 응답 — 내 계정 조회 */
const ME = {
  id: '019ac0de-0000-7000-8000-000000000001',
  kind: '소유자',
  member_name: '정하람',
  email: 'haram@example.com',
  org_id: '019ac0de-0000-7000-8000-0000000000aa',
  org_name: '하람 공방',
} as const;

const originalAdapter = client.defaults.adapter;
let meStatus: 200 | 401 | 503 = 200;
let logoutFails = false;

const adapter: AxiosAdapter = (config) => {
  if (config.method === 'delete' && config.url === '/api/v1/auth/sessions/current') {
    if (logoutFails) {
      return Promise.reject(new AxiosError('끊김', 'ERR_NETWORK', config));
    }
    meStatus = 401;
    return Promise.resolve({ status: 204, statusText: '', data: null, headers: {}, config });
  }
  if (config.url === '/api/v1/me' && meStatus === 200) {
    return Promise.resolve({ status: 200, statusText: 'OK', data: ME, headers: {}, config });
  }
  return Promise.reject(
    new AxiosError('실패', 'ERR_BAD_REQUEST', config, null, {
      status: config.url === '/api/v1/me' ? meStatus : 404,
      statusText: '',
      data: {},
      headers: new AxiosHeaders(),
      config,
    }),
  );
};

beforeEach(() => {
  meStatus = 200;
  logoutFails = false;
  window.localStorage.clear();
  // jsdom은 창 폭이 1024인데 미디어 질의는 모두 맞다고 답한다 — 넓은 화면의 첫 열림이 좁은 폭의 덮개로 열리지 않게 닫아 둔 기억을 둔다
  window.localStorage.setItem('mlaa.agent.open', '0');
  client.defaults.adapter = adapter;
});

afterEach(() => {
  client.defaults.adapter = originalAdapter;
});

function renderShell(path = '/') {
  const Stub = createRoutesStub([
    {
      path: '/',
      Component: () => (
        <SessionBootstrap>
          <ShellFrame nav={APP_NAV} />
        </SessionBootstrap>
      ),
      children: [{ index: true, id: 'PG-HOME-01', Component: () => <p>본문</p> }],
    },
    { path: '/login', Component: () => <p>로그인 화면</p> },
  ]);
  const queryClient = createQueryClient();
  render(
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <Stub initialEntries={[path]} />
      </ThemeProvider>
    </QueryClientProvider>,
  );
  return queryClient;
}

test('로그인했으면 상단 바 · 왼쪽 메뉴 · 본문을 그리고 지금 화면에 표시를 한다', async () => {
  renderShell();

  expect(await screen.findByText('본문')).toBeInTheDocument();
  expect(screen.getByText('정하람')).toBeInTheDocument();
  const menu = screen.getByRole('navigation', { name: '왼쪽 메뉴' });
  expect(menu).toBeInTheDocument();
  expect(screen.getByRole('link', { name: '프로젝트' })).toHaveAttribute('aria-current', 'page');
  // 지금 위치 — 메뉴와 같은 자료에서 나온다
  expect(screen.getByRole('navigation', { name: '지금 위치' })).toHaveTextContent('프로젝트');
});

test('세션을 확인하는 동안에는 뼈대를 보이고 본문을 그리지 않는다', () => {
  renderShell();

  expect(screen.getByRole('status', { name: '불러오는 중…' })).toBeInTheDocument();
  expect(screen.queryByText('본문')).toBeNull();
});

test('로그인하지 않고 첫 주소로 오면 주소를 바꾸지 않고 메인 페이지를 그린다', async () => {
  meStatus = 401;
  renderShell();

  expect(
    await screen.findByRole('heading', { level: 1, name: /사람은 목표를, AI는 구현을/ }),
  ).toBeInTheDocument();
  expect(screen.queryByText('본문', { selector: 'p' })).toBeNull();
  expect(screen.queryByText('로그인 화면')).toBeNull();
});

test('로그인하지 않고 다른 보호 주소로 오면 로그인 화면으로 보낸다', async () => {
  meStatus = 401;
  renderShell('/?panel=x');

  expect(await screen.findByText('로그인 화면')).toBeInTheDocument();
});

test('세션을 확인하지 못하면 로그인으로 보내지 않고 오류와 다시 시도를 보인다', async () => {
  meStatus = 503;
  renderShell();

  expect(await screen.findByRole('alert')).toHaveTextContent('서버에 연결하지 못했습니다');
  meStatus = 200;
  screen.getByRole('button', { name: '다시 시도' }).click();
  expect(await screen.findByText('본문')).toBeInTheDocument();
});

test('메뉴 단추는 메뉴를 접고 펴며 이름이 상태를 따라 바뀌고, 둔 상태를 기억한다', async () => {
  renderShell();
  await screen.findByText('본문');

  const button = screen.getByRole('button', { name: '메뉴 접기' });
  expect(button).toHaveAttribute('aria-expanded', 'true');
  button.click();

  await waitFor(() =>
    expect(screen.getByRole('button', { name: '메뉴 펴기' })).toHaveAttribute(
      'aria-expanded',
      'false',
    ),
  );
  // 아이콘 줄에서도 메뉴는 이름으로 찾을 수 있다
  expect(screen.getByRole('link', { name: '프로젝트' })).toBeInTheDocument();
  expect(window.localStorage.getItem('mlaa.menu.collapsed')).toBe('1');
});

test('테마 고르기에서 모양을 고르면 문서 뿌리의 모양이 바뀌고 기억한다', async () => {
  renderShell();
  await screen.findByText('본문');

  // 고른 적이 없으면 어두운 모양으로 시작한다
  await waitFor(() => expect(document.documentElement).toHaveClass('dark'));

  screen.getByRole('button', { name: '테마 고르기' }).click();
  (await screen.findByRole('radio', { name: '밝게' })).click();
  await waitFor(() => expect(document.documentElement).not.toHaveClass('dark'));
  expect(window.localStorage.getItem('mlaa.appearance')).toBe('light');

  screen.getByRole('radio', { name: '어둡게' }).click();
  await waitFor(() => expect(document.documentElement).toHaveClass('dark'));
  expect(window.localStorage.getItem('mlaa.appearance')).toBe('dark');
});

test('쓰던 중 로그인이 끝나면 보던 화면 위에 덮개를 띄우고, 다시 로그인하러 갈 때 캐시를 비운다', async () => {
  const queryClient = renderShell();
  await screen.findByText('본문');

  // 다른 조회가 401로 답한다
  await expect(client.get('/api/v1/projects')).rejects.toBeDefined();
  meStatus = 401;
  await expect(client.get('/api/v1/me')).rejects.toBeDefined();

  expect(await screen.findByRole('heading', { name: '로그인이 끝났습니다' })).toBeInTheDocument();
  // 보던 화면은 덮개 아래에 그대로 있다
  expect(screen.getByText('본문')).toBeInTheDocument();

  screen.getByRole('button', { name: '다시 로그인' }).click();
  expect(await screen.findByText('로그인 화면')).toBeInTheDocument();
  // 앞 계정이 읽은 것은 남지 않는다(세션 조회는 다시 생기지만 자료가 없다)
  for (const query of queryClient.getQueryCache().getAll()) {
    expect(query.state.data).toBeUndefined();
  }
});

test('내 계정 메뉴는 지금 쓰는 계정을 보이고, 로그아웃하면 로그인 화면으로 간다', async () => {
  const queryClient = renderShell();
  await screen.findByText('본문');

  const opener = screen.getByRole('button', { name: '내 계정 메뉴' });
  expect(opener).toHaveAttribute('aria-expanded', 'false');
  opener.click();
  expect(await screen.findByText('하람 공방 · 소유자 계정')).toBeInTheDocument();
  // 왼쪽 위는 조직 이름이다
  expect(screen.getByRole('link', { name: /하람 공방/ })).toHaveAttribute('href', '/');

  screen.getByRole('button', { name: '로그아웃' }).click();

  expect(await screen.findByText('로그인 화면')).toBeInTheDocument();
  // 덮개(로그인이 끝났습니다)는 뜨지 않는다 — 스스로 나간 것이다
  expect(screen.queryByRole('heading', { name: '로그인이 끝났습니다' })).toBeNull();
  for (const query of queryClient.getQueryCache().getAll()) {
    expect(query.state.data).toBeUndefined();
  }
});

test('로그아웃하지 못하면 까닭을 알리고 로그인한 채로 둔다', async () => {
  logoutFails = true;
  renderShell();
  await screen.findByText('본문');

  screen.getByRole('button', { name: '내 계정 메뉴' }).click();
  (await screen.findByRole('button', { name: '로그아웃' })).click();

  expect(await screen.findByRole('alert')).toHaveTextContent('로그아웃하지 못했습니다');
  expect(screen.getByText('본문')).toBeInTheDocument();
});

test('내 계정 메뉴는 Esc로 닫힌다', async () => {
  renderShell();
  await screen.findByText('본문');

  screen.getByRole('button', { name: '내 계정 메뉴' }).click();
  await screen.findByRole('button', { name: '로그아웃' });
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));

  await waitFor(() => expect(screen.queryByRole('button', { name: '로그아웃' })).toBeNull());
});
