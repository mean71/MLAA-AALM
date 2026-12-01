import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import { AxiosError, AxiosHeaders, type AxiosAdapter } from 'axios';
import { createRoutesStub } from 'react-router';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { client } from '../../../../shared/api/client';
import { getMeQueryKey } from '../../../../shared/api/generated/@tanstack/react-query.gen';
import { createQueryClient } from '../../../../shared/api/query-client';
import { useSession } from '../model/session';
import { LoginPage } from './login-page';

const originalAdapter = client.defaults.adapter;
const originalCredentials = navigator.credentials;

/** 받은 요청(메서드 주소)을 적어 둔다 */
let seen: Array<{ call: string; body: unknown; headers: Record<string, unknown> }> = [];
/** 로그인 끝 요청의 답 */
let finish: { status: number; headers?: Record<string, string> } = { status: 201 };

function bytes(...values: number[]): ArrayBuffer {
  return new Uint8Array(values).buffer;
}

/** 계약 모양의 대역 응답 — 로그인 시작 · 끝 · 내 계정 */
const adapter: AxiosAdapter = (config) => {
  const call = `${config.method?.toUpperCase()} ${config.url}`;
  seen.push({
    call,
    body: typeof config.data === 'string' ? JSON.parse(config.data) : config.data,
    headers: { ...config.headers },
  });
  const ok = (status: number, data: unknown) =>
    Promise.resolve({ status, statusText: '', data, headers: {}, config });
  if (call === 'POST /api/v1/auth/sessions/options') {
    return ok(200, {
      ceremony_id: 'cer-1',
      expires_at: '2026-11-27T04:00:00Z',
      public_key: { challenge: 'AQID', rpId: 'localhost', userVerification: 'required' },
    });
  }
  if (call === 'POST /api/v1/auth/sessions' && finish.status === 201) {
    return ok(201, {
      account_id: '019ac0de-0000-7000-8000-000000000001',
      account_kind: '소유자',
      organization_id: '019ac0de-0000-7000-8000-0000000000aa',
      expires_at: '2026-11-27T12:00:00Z',
    });
  }
  if (call === 'GET /api/v1/me') {
    return ok(200, { id: '019ac0de-0000-7000-8000-000000000001', member_name: '정하람' });
  }
  return Promise.reject(
    new AxiosError('실패', 'ERR_BAD_REQUEST', config, null, {
      status: finish.status,
      statusText: '',
      data: {},
      headers: new AxiosHeaders(finish.headers ?? {}),
      config,
    }),
  );
};

function stubPasskey(get: () => Promise<unknown>) {
  Object.defineProperty(navigator, 'credentials', { configurable: true, value: { get } });
}

const assertion = {
  id: 'cred',
  rawId: bytes(1),
  getClientExtensionResults: () => ({}),
  response: {
    clientDataJSON: bytes(2),
    authenticatorData: bytes(3),
    signature: bytes(4),
    userHandle: bytes(5),
  },
};

beforeEach(() => {
  seen = [];
  finish = { status: 201 };
  client.defaults.adapter = adapter;
});

afterEach(() => {
  client.defaults.adapter = originalAdapter;
  Object.defineProperty(navigator, 'credentials', {
    configurable: true,
    value: originalCredentials,
  });
});

function renderLogin(): QueryClient {
  const Stub = createRoutesStub([
    { path: '/login', Component: LoginPage },
    { path: '/signup', Component: () => <p>가입 화면</p> },
  ]);
  const queryClient = createQueryClient();
  render(
    <QueryClientProvider client={queryClient}>
      <Stub initialEntries={['/login']} />
    </QueryClientProvider>,
  );
  return queryClient;
}

test('넣을 칸이 없다 — 안내와 패스키 단추, 가입 · 서비스 소개로 가는 길이 있다', () => {
  renderLogin();

  expect(screen.getByRole('heading', { name: '로그인' })).toBeInTheDocument();
  expect(screen.getByText(/계정이나 이메일을 넣지 않습니다/)).toBeInTheDocument();
  expect(screen.queryByRole('textbox')).toBeNull();
  expect(screen.getByRole('link', { name: '가입' })).toHaveAttribute('href', '/signup');
  expect(screen.getByRole('link', { name: '서비스 소개' })).toHaveAttribute('href', '/');
});

test('복구 신청은 화면이 열리기 전이라 링크가 아닌 글과 「준비 중」으로 보이고, 쓰는 사람을 알린다', () => {
  renderLogin();

  const recover = screen.getByText(/복구 신청$/);
  expect(recover.closest('a')).toBeNull();
  expect(recover).toHaveTextContent('준비 중');
  expect(screen.queryByRole('link', { name: /복구/ })).toBeNull();
  expect(screen.getByText(/조직 관리자에게 다시 연결해 달라고/)).toBeInTheDocument();
});

test('패스키로 로그인하면 시작 → 패스키 창 → 끝 차례로 보내고 내 계정을 새로 읽는다', async () => {
  const get = vi.fn(() => Promise.resolve(assertion));
  stubPasskey(get);
  const queryClient = renderLogin();

  screen.getByRole('button', { name: '패스키로 로그인' }).click();

  await waitFor(() => expect(queryClient.getQueryData(getMeQueryKey())).toBeDefined());
  expect(seen.map((item) => item.call)).toEqual([
    'POST /api/v1/auth/sessions/options',
    'POST /api/v1/auth/sessions',
    'GET /api/v1/me',
  ]);
  // 서버 도전값을 바이트로 바꿔 패스키 창에 넘기고, 서명은 글로 바꿔 그대로 보낸다
  expect(get).toHaveBeenCalledOnce();
  expect(seen[1].body).toMatchObject({
    ceremony_id: 'cer-1',
    credential: { id: 'cred', rawId: 'AQ', type: 'public-key', response: { signature: 'BA' } },
  });
  expect(seen[1].headers['Idempotency-Key']).toBeTruthy();
  expect(screen.queryByRole('alert')).toBeNull();
});

test('패스키 창이 떠 있는 동안 단추가 확인 중으로 바뀌고 다시 누를 수 없다', async () => {
  let release: (value: unknown) => void = () => {};
  stubPasskey(() => new Promise((resolve) => (release = resolve)));
  renderLogin();

  screen.getByRole('button', { name: '패스키로 로그인' }).click();

  expect(await screen.findByRole('button', { name: '확인 중' })).toBeDisabled();
  release(assertion);
  expect(await screen.findByRole('button', { name: '패스키로 로그인' })).toBeEnabled();
});

test('로그인하지 못하면 까닭을 가르지 않고 한 문구만 보인다', async () => {
  // 서버가 거부했을 때
  finish = { status: 401 };
  stubPasskey(() => Promise.resolve(assertion));
  renderLogin();
  screen.getByRole('button', { name: '패스키로 로그인' }).click();
  expect(await screen.findByRole('alert')).toHaveTextContent('로그인하지 못했습니다');
});

test('패스키 창을 닫아도 같은 문구다', async () => {
  stubPasskey(() => Promise.reject(new DOMException('취소', 'NotAllowedError')));
  renderLogin();
  screen.getByRole('button', { name: '패스키로 로그인' }).click();

  const alert = await screen.findByRole('alert');
  expect(alert).toHaveTextContent('로그인하지 못했습니다');
  expect(alert.textContent).toBe('로그인하지 못했습니다');
});

test('속도 제한에 걸리면 다시 시도할 수 있는 때를 알린다', async () => {
  finish = { status: 429, headers: { 'Retry-After': '45' } };
  stubPasskey(() => Promise.resolve(assertion));
  renderLogin();
  screen.getByRole('button', { name: '패스키로 로그인' }).click();

  expect(await screen.findByRole('alert')).toHaveTextContent('45초 뒤에 다시 시도해 주세요');
});

test('로그인하면 세션을 보고 있던 바깥 틀이 새 계정을 받는다 — 로그인 화면에 머물지 않는다', async () => {
  // 로그인 전: 내 계정 조회는 401
  let signedIn = false;
  const inner = client.defaults.adapter as AxiosAdapter;
  client.defaults.adapter = (config) => {
    if (config.url === '/api/v1/me' && !signedIn) {
      return Promise.reject(
        new AxiosError('실패', 'ERR_BAD_REQUEST', config, null, {
          status: 401,
          statusText: '',
          data: {},
          headers: new AxiosHeaders(),
          config,
        }),
      );
    }
    if (config.url === '/api/v1/auth/sessions') {
      signedIn = true;
    }
    return inner(config);
  };
  stubPasskey(() => Promise.resolve(assertion));

  /** 배치 틀처럼 세션을 보고 있다가, 로그인되면 안쪽 화면 대신 다른 것을 그린다 */
  function Frame() {
    const session = useSession();
    return session.status === 'signed-in' ? <p>로그인 뒤 화면</p> : <LoginPage />;
  }
  const Stub = createRoutesStub([{ path: '/login', Component: Frame }]);
  render(
    <QueryClientProvider client={createQueryClient()}>
      <Stub initialEntries={['/login']} />
    </QueryClientProvider>,
  );

  (await screen.findByRole('button', { name: '패스키로 로그인' })).click();

  expect(await screen.findByText('로그인 뒤 화면')).toBeInTheDocument();
});
