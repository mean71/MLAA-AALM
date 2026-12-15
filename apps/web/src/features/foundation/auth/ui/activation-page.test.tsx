import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { AxiosError, AxiosHeaders, type AxiosAdapter } from 'axios';
import { createRoutesStub } from 'react-router';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { client } from '../../../../shared/api/client';
import { createQueryClient } from '../../../../shared/api/query-client';
import { ActivationPage, forgetHeldActivationCode } from './activation-page';

const originalAdapter = client.defaults.adapter;
const originalCredentials = navigator.credentials;

let seen: Array<{ call: string; body: Record<string, unknown> }> = [];
let valid = true;
let fail: Record<string, number> = {};
let retryAfter: string | null = null;

/** 계약 모양의 대역 응답 — 활성화 확인 · 인증번호 · 패스키 등록 */
const adapter: AxiosAdapter = (config) => {
  const call = `${config.method?.toUpperCase()} ${config.url}`;
  seen.push({ call, body: typeof config.data === 'string' ? JSON.parse(config.data) : {} });
  const ok = (status: number, data: unknown) =>
    Promise.resolve({ status, statusText: '', data, headers: {}, config });
  if (fail[call]) {
    return Promise.reject(
      new AxiosError('실패', 'ERR_BAD_REQUEST', config, null, {
        status: fail[call],
        statusText: '',
        data: {},
        headers: new AxiosHeaders(retryAfter ? { 'Retry-After': retryAfter } : {}),
        config,
      }),
    );
  }
  switch (call) {
    case 'POST /api/v1/auth/activation/check':
      return ok(200, { valid, account_display: '김작성 · 업무 계정', account_kind: '작업' });
    case 'POST /api/v1/auth/email-codes':
      return ok(202, {
        flow_token: 'flow-token-0123456789abcdef',
        expires_at: '2026-11-27T04:10:00Z',
        resend_after: '2026-11-27T04:01:00Z',
      });
    case 'POST /api/v1/auth/email-codes/verify':
      return ok(200, { email_code_ids: ['019ac0de-0000-7000-8000-00000000c0de'] });
    case 'POST /api/v1/auth/passkeys/options':
      return ok(200, {
        ceremony_id: 'cer-3',
        expires_at: '2026-11-27T04:05:00Z',
        public_key: {
          challenge: 'AQID',
          rp: { id: 'localhost', name: 'MLAA' },
          user: { id: 'BAU', name: 'writer', displayName: '김작성' },
          pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
          authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
        },
      });
    case 'POST /api/v1/auth/passkeys':
      return ok(201, { authenticator_id: 'a', account_id: 'b' });
    default:
      return Promise.reject(new AxiosError('모르는 호출 ' + call, 'ERR_BAD_REQUEST', config));
  }
};

const registration = {
  id: 'cred',
  rawId: new Uint8Array([1]).buffer,
  getClientExtensionResults: () => ({}),
  response: {
    clientDataJSON: new Uint8Array([2]).buffer,
    attestationObject: new Uint8Array([3]).buffer,
  },
};

beforeEach(() => {
  forgetHeldActivationCode();
  seen = [];
  valid = true;
  fail = {};
  retryAfter = null;
  client.defaults.adapter = adapter;
  window.history.replaceState(null, '', '/activate#ACT-CODE-1');
  Object.defineProperty(navigator, 'credentials', {
    configurable: true,
    value: { create: vi.fn(() => Promise.resolve(registration)) },
  });
});

afterEach(() => {
  client.defaults.adapter = originalAdapter;
  Object.defineProperty(navigator, 'credentials', {
    configurable: true,
    value: originalCredentials,
  });
});

function renderActivation() {
  const Stub = createRoutesStub([
    { path: '/activate', Component: ActivationPage },
    { path: '/login', Component: () => <p>로그인 화면</p> },
  ]);
  return render(
    <QueryClientProvider client={createQueryClient()}>
      <Stub initialEntries={['/activate']} />
    </QueryClientProvider>,
  );
}

function calls(): string[] {
  return seen.map((item) => item.call);
}

test('링크로 열면 # 조각의 코드로 계정 표시만 조회한다 — 번호를 보내지도 코드를 쓰지도 않는다', async () => {
  renderActivation();

  expect(await screen.findByText('김작성 · 업무 계정')).toBeInTheDocument();
  expect(window.location.hash).toBe('');
  expect(calls()).toEqual(['POST /api/v1/auth/activation/check']);
  expect(seen[0].body).toEqual({ activation_code: 'ACT-CODE-1' });
  // 코드는 화면에 보이지 않는다
  expect(screen.queryByText(/ACT-CODE-1/)).toBeNull();
});

test('쓸 수 없는 코드면 발급자에게 다시 요청하라고 알리고 넘어가지 않는다', async () => {
  valid = false;
  renderActivation();

  expect(await screen.findByRole('alert')).toHaveTextContent(
    '발급한 조직 관리자에게 다시 보내 달라고 요청하세요',
  );
  expect(screen.queryByRole('button', { name: '다음' })).toBeNull();
});

test('주소에서 코드를 지운 뒤 화면이 곧바로 다시 그려져도 같은 코드로 이어 간다', async () => {
  const first = renderActivation();
  expect(await screen.findByText('김작성 · 업무 계정')).toBeInTheDocument();
  expect(window.location.hash).toBe('');
  // 로그아웃 직후 세션을 다시 읽는 동안 배치 틀이 화면을 내렸다가 다시 그리는 경우
  first.unmount();
  renderActivation();

  expect(await screen.findByText('김작성 · 업무 계정')).toBeInTheDocument();
  expect(screen.queryByLabelText('활성화 코드')).toBeNull();
  expect(seen.map((item) => item.body)).toEqual([
    { activation_code: 'ACT-CODE-1' },
    { activation_code: 'ACT-CODE-1' },
  ]);
});

test('링크 없이 열면 활성화 코드를 손으로 넣는다', async () => {
  window.history.replaceState(null, '', '/activate');
  renderActivation();

  screen.getByRole('button', { name: '다음' }).click();
  expect(await screen.findByText('활성화 코드를 적어 주세요')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('활성화 코드'), { target: { value: ' ACT-TYPED ' } });
  screen.getByRole('button', { name: '다음' }).click();

  expect(await screen.findByText('김작성 · 업무 계정')).toBeInTheDocument();
  expect(seen[0].body).toEqual({ activation_code: 'ACT-TYPED' });
});

test('계정 확인 → 인증번호 → 패스키 등록 → 로그인으로 이어진다', async () => {
  renderActivation();
  (await screen.findByRole('button', { name: '다음' })).click();

  // ② 여는 것만으로는 번호를 보내지 않는다
  expect(await screen.findByRole('heading', { name: '이메일 인증번호' })).toBeInTheDocument();
  expect(calls()).not.toContain('POST /api/v1/auth/email-codes');
  screen.getByRole('button', { name: '번호 받기' }).click();
  fireEvent.change(await screen.findByLabelText('인증번호'), { target: { value: '123456' } });
  screen.getByRole('button', { name: '번호 확인' }).click();

  // ③
  expect(await screen.findByRole('heading', { name: '패스키 등록' })).toBeInTheDocument();
  // ① 에서 확인한 계정을 다시 조회하지 않고 ③ 까지 보인다
  expect(screen.getByText('김작성 · 업무 계정')).toHaveAttribute(
    'data-design-id',
    'PG-AUTH-03-D1:d-acct',
  );
  const sent = seen.find((item) => item.call === 'POST /api/v1/auth/email-codes')!;
  expect(sent.body).toEqual({ purpose: '활성화', activation_code: 'ACT-CODE-1' });
  const verified = seen.find((item) => item.call === 'POST /api/v1/auth/email-codes/verify')!;
  expect(verified.body).toEqual({
    flow_token: 'flow-token-0123456789abcdef',
    code: '123456',
    activation_code: 'ACT-CODE-1',
  });

  screen.getByRole('button', { name: '패스키 등록' }).click();

  expect(await screen.findByText('로그인 화면')).toBeInTheDocument();
  const finish = seen.find((item) => item.call === 'POST /api/v1/auth/passkeys')!;
  expect(finish.body).toMatchObject({ ceremony_id: 'cer-3', activation_code: 'ACT-CODE-1' });
});

test('번호가 틀리면 칸 아래에 알리고 패스키 단계로 넘어가지 않는다', async () => {
  fail['POST /api/v1/auth/email-codes/verify'] = 422;
  renderActivation();
  (await screen.findByRole('button', { name: '다음' })).click();
  (await screen.findByRole('button', { name: '번호 받기' })).click();
  fireEvent.change(await screen.findByLabelText('인증번호'), { target: { value: '000000' } });
  screen.getByRole('button', { name: '번호 확인' }).click();

  expect(await screen.findByText('번호가 틀립니다')).toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: '패스키 등록' })).toBeNull();
});

test('[0019 16-3] 인증번호 다시 받기 한도 429는 몇 분 뒤 다시 받을 수 있는지 알린다', async () => {
  fail['POST /api/v1/auth/email-codes'] = 429;
  retryAfter = '1500';
  renderActivation();
  (await screen.findByRole('button', { name: '다음' })).click();
  (await screen.findByRole('button', { name: '번호 받기' })).click();

  expect(await screen.findByRole('alert')).toHaveTextContent('25분 뒤에 다시 시도');
  expect(screen.getByRole('alert')).not.toHaveTextContent('1500');
});

test('[0019 16-3] 인증번호 다시 받기 429에 다시 할 수 있는 때가 없으면 지금 글 그대로 알린다', async () => {
  fail['POST /api/v1/auth/email-codes'] = 429;
  renderActivation();
  (await screen.findByRole('button', { name: '다음' })).click();
  (await screen.findByRole('button', { name: '번호 받기' })).click();

  expect(await screen.findByRole('alert')).toHaveTextContent('잠시 뒤 다시 시도해 주세요');
});
