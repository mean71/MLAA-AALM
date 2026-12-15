import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { AxiosError, AxiosHeaders, type AxiosAdapter } from 'axios';
import { createRoutesStub } from 'react-router';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { client } from '../../../../shared/api/client';
import { createQueryClient } from '../../../../shared/api/query-client';
import { buildConsents, readFragmentCode } from '../model/signup';
import { SignupPage } from './signup-page';

const originalAdapter = client.defaults.adapter;
const originalCredentials = navigator.credentials;

let gate: '열림' | '초대만' | '닫힘' = '초대만';
let seen: Array<{ call: string; body: Record<string, unknown>; key: unknown }> = [];
/** 연산마다 실패시킬 상태(없으면 성공) */
let fail: Record<string, number> = {};
let problem: Record<string, unknown> = {};
let retryAfter: string | null = null;

function bytes(...values: number[]): ArrayBuffer {
  return new Uint8Array(values).buffer;
}

const EMAIL_CODE_ID = '019ac0de-0000-7000-8000-00000000c0de';

/** 계약 모양의 대역 응답 — 가입 문 · 고지 문서 · 인증번호 · 가입 · 패스키 등록 */
const adapter: AxiosAdapter = (config) => {
  // 질의는 주소에 실려 온다
  const [path, search = ''] = (config.url ?? '').split('?');
  const kind = new URLSearchParams(search).get('kind');
  const call = `${config.method?.toUpperCase()} ${path}`;
  seen.push({
    call,
    body: typeof config.data === 'string' ? JSON.parse(config.data) : {},
    key: config.headers.get('Idempotency-Key'),
  });
  const ok = (status: number, data: unknown) =>
    Promise.resolve({ status, statusText: '', data, headers: {}, config });
  if (fail[call]) {
    return Promise.reject(
      new AxiosError('실패', 'ERR_BAD_REQUEST', config, null, {
        status: fail[call],
        statusText: '',
        data: problem,
        headers: new AxiosHeaders(retryAfter ? { 'Retry-After': retryAfter } : {}),
        config,
      }),
    );
  }
  switch (call) {
    case 'GET /api/v1/public/signup-gate':
      return ok(200, { gate });
    case 'GET /api/v1/public/legal-documents':
      return ok(200, {
        kind,
        version: kind === '이용약관' ? 3 : 2,
        effective_at: '2026-11-01T00:00:00Z',
        body: '',
      });
    case 'POST /api/v1/auth/email-codes':
      return ok(202, {
        flow_token: 'flow-token-0123456789abcdef',
        expires_at: '2026-11-27T04:10:00Z',
        resend_after: '2026-11-27T04:01:00Z',
      });
    case 'POST /api/v1/auth/email-codes/verify':
      return ok(200, { email_code_ids: [EMAIL_CODE_ID] });
    case 'POST /api/v1/auth/signup':
      return ok(201, {
        organization_id: '019ac0de-0000-7000-8000-0000000000aa',
        account_id: '019ac0de-0000-7000-8000-000000000001',
        member_id: '019ac0de-0000-7000-8000-000000000002',
        registration_code: 'REG-CODE-ONCE',
        registration_code_expires_at: '2026-11-27T05:00:00Z',
        recovery_code: 'RCV-1111-2222-3333',
      });
    case 'POST /api/v1/auth/passkeys/options':
      return ok(200, {
        ceremony_id: 'cer-9',
        expires_at: '2026-11-27T04:05:00Z',
        public_key: {
          challenge: 'AQID',
          rp: { id: 'localhost', name: 'MLAA' },
          user: { id: 'BAU', name: 'owner', displayName: '소유자 계정' },
          pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
          authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
        },
      });
    case 'POST /api/v1/auth/passkeys':
      return ok(201, {
        authenticator_id: '019ac0de-0000-7000-8000-0000000000bb',
        account_id: '019ac0de-0000-7000-8000-000000000001',
      });
    default:
      return Promise.reject(new AxiosError('모르는 호출 ' + call, 'ERR_BAD_REQUEST', config));
  }
};

const registration = {
  id: 'cred',
  rawId: bytes(1),
  authenticatorAttachment: 'platform',
  getClientExtensionResults: () => ({}),
  response: {
    clientDataJSON: bytes(2),
    attestationObject: bytes(3),
    getTransports: () => ['internal'],
  },
};

beforeEach(() => {
  gate = '초대만';
  seen = [];
  fail = {};
  problem = {};
  retryAfter = null;
  client.defaults.adapter = adapter;
  window.history.replaceState(null, '', '/signup');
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

function renderSignup() {
  const Stub = createRoutesStub([
    { path: '/signup', Component: SignupPage },
    { path: '/login', Component: () => <p>로그인 화면</p> },
  ]);
  render(
    <QueryClientProvider client={createQueryClient()}>
      <Stub initialEntries={['/signup']} />
    </QueryClientProvider>,
  );
}

function type(label: string, value: string) {
  const input = screen.getByLabelText(label);
  fireEvent.change(input, { target: { value } });
  fireEvent.blur(input);
}

function calls(): string[] {
  return seen.map((item) => item.call).filter((call) => call.startsWith('POST'));
}

/** 이메일 확인까지 */
async function verifyEmail() {
  type('이메일', 'haram@example.com');
  screen.getByRole('button', { name: '번호 받기' }).click();
  await screen.findByText(/번호를 보냈습니다/);
  type('인증번호', '123456');
  screen.getByRole('button', { name: '번호 확인' }).click();
  await screen.findByText('확인됨');
}

test('가입 문이 닫혔으면 양식 대신 안내만 보인다', async () => {
  gate = '닫힘';
  renderSignup();

  expect(await screen.findByText('지금은 가입을 받지 않습니다')).toBeInTheDocument();
  expect(screen.queryByLabelText('이메일')).toBeNull();
});

test('가입 문이 열림이면 초대 코드 칸이 보이지 않는다', async () => {
  gate = '열림';
  renderSignup();

  expect(await screen.findByLabelText('이메일')).toBeInTheDocument();
  expect(screen.queryByLabelText('초대 코드')).toBeNull();
});

test('가입 문을 읽지 못하면 오류와 다시 시도를 보인다', async () => {
  // 다시 시도하지 않는 실패(끊김 · 서버 오류는 조회 캐시가 두 번 더 시도한 뒤에 보인다)
  fail['GET /api/v1/public/signup-gate'] = 403;
  renderSignup();

  expect(await screen.findByRole('alert')).toHaveTextContent('화면을 불러오지 못했습니다');
  fail = {};
  screen.getByRole('button', { name: '다시 시도' }).click();
  expect(await screen.findByLabelText('이메일')).toBeInTheDocument();
});

test('약관 동의 아래 이용약관 · 개인정보 처리방침을 새 창으로 여는 링크가 있다', async () => {
  gate = '열림';
  renderSignup();

  const terms = await screen.findByRole('link', { name: /이용약관 보기/ });
  const privacy = screen.getByRole('link', { name: /개인정보 처리방침 보기/ });
  expect(terms).toHaveAttribute('href', '/terms');
  expect(privacy).toHaveAttribute('href', '/privacy');
  for (const link of [terms, privacy]) {
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveTextContent('(새 창)');
  }
  expect(screen.getByRole('heading', { level: 1 })).toHaveAttribute(
    'data-design-id',
    'PG-AUTH-02:title',
  );
});

test('초대 링크로 열면 # 조각의 코드가 칸에 채워지고 주소에서 지워진다', async () => {
  window.history.replaceState(null, '', '/signup#INVITE-ABC');
  renderSignup();

  expect(await screen.findByLabelText('초대 코드')).toHaveValue('INVITE-ABC');
  expect(window.location.hash).toBe('');
});

test('화면을 열기만 해서는 번호를 보내지 않고, 이메일이 틀리면 보내지 않는다', async () => {
  renderSignup();
  await screen.findByLabelText('이메일');
  expect(calls()).toEqual([]);

  type('초대 코드', 'INVITE-ABC');
  type('이메일', '주소가 아님');
  screen.getByRole('button', { name: '번호 받기' }).click();

  expect(await screen.findByText('이메일 주소를 확인해 주세요')).toBeInTheDocument();
  expect(calls()).toEqual([]);
});

test('번호가 틀리면 칸 아래에 알리고 가입 단추는 눌리지 않는다', async () => {
  fail['POST /api/v1/auth/email-codes/verify'] = 422;
  renderSignup();
  await screen.findByLabelText('이메일');
  type('초대 코드', 'INVITE-ABC');
  type('이메일', 'haram@example.com');
  screen.getByRole('button', { name: '번호 받기' }).click();
  await screen.findByText(/번호를 보냈습니다/);
  type('인증번호', '000000');
  screen.getByRole('button', { name: '번호 확인' }).click();

  expect(await screen.findByText('번호가 틀립니다')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: '가입' })).toBeDisabled();
});

test('동의와 연령 확인을 켜지 않으면 가입되지 않고 그 칸 아래에 알린다', async () => {
  renderSignup();
  await screen.findByLabelText('이메일');
  type('초대 코드', 'INVITE-ABC');
  await verifyEmail();
  type('조직 이름', '하람 공방');
  type('내 표시 이름', '정하람');
  // 미리 켜 두지 않는다
  expect(screen.getByLabelText('이용약관에 동의합니다')).not.toBeChecked();
  expect(screen.getByLabelText('만 14세 이상입니다')).not.toBeChecked();

  screen.getByRole('button', { name: '가입' }).click();

  expect(await screen.findByText('이용약관에 동의해야 가입할 수 있습니다')).toBeInTheDocument();
  expect(screen.getByText('만 14세 이상만 가입할 수 있습니다')).toBeInTheDocument();
  expect(calls()).not.toContain('POST /api/v1/auth/signup');
});

test('가입 → 소유자 계정 패스키 → 복구 코드 보관 → 로그인으로 이어진다', async () => {
  renderSignup();
  await screen.findByLabelText('이메일');
  type('초대 코드', 'INVITE-ABC');
  await verifyEmail();
  type('조직 이름', ' 하람 공방 ');
  type('내 표시 이름', '정하람');
  screen.getByLabelText('이용약관에 동의합니다').click();
  screen.getByLabelText('만 14세 이상입니다').click();
  screen.getByRole('button', { name: '가입' }).click();

  // ② 패스키 — 등록 코드는 화면에 보이지 않는다
  expect(
    await screen.findByRole('heading', { name: '소유자 계정 패스키 등록' }),
  ).toBeInTheDocument();
  expect(screen.getByText('하람 공방 — 소유자 계정(조직 관리용)')).toBeInTheDocument();
  expect(screen.queryByText(/REG-CODE-ONCE/)).toBeNull();

  const signupCall = seen.find((item) => item.call === 'POST /api/v1/auth/signup')!;
  expect(signupCall.body).toMatchObject({
    email: 'haram@example.com',
    organization_name: '하람 공방',
    display_name: '정하람',
    flow_token: 'flow-token-0123456789abcdef',
    email_code_id: EMAIL_CODE_ID,
    invitation_code: 'INVITE-ABC',
    age_confirmed: true,
  });
  expect(signupCall.body.consents).toEqual(buildConsents({ terms: 3, privacy: 2 }, false));
  expect(signupCall.key).toBeTruthy();

  screen.getByRole('button', { name: '소유자 계정 패스키 등록' }).click();

  // ③ 복구 코드 — 한 번 보인다
  expect(await screen.findByRole('heading', { name: '복구 코드 보관' })).toBeInTheDocument();
  expect(screen.getByText('RCV-1111-2222-3333')).toBeInTheDocument();
  const finish = seen.find((item) => item.call === 'POST /api/v1/auth/passkeys')!;
  expect(finish.body).toMatchObject({
    ceremony_id: 'cer-9',
    activation_code: 'REG-CODE-ONCE',
    credential: { id: 'cred', response: { attestationObject: 'Aw' } },
  });

  // 보관 확인을 켜야 넘어간다
  screen.getByRole('button', { name: '다음' }).click();
  expect(await screen.findByText('복구 코드를 보관했는지 확인해 주세요')).toBeInTheDocument();
  screen.getByLabelText('복구 코드를 보관했습니다').click();
  screen.getByRole('button', { name: '다음' }).click();

  expect(await screen.findByText('로그인 화면')).toBeInTheDocument();
});

test('패스키 등록을 끝내지 못하면 아무것도 바뀌지 않고 다시 할 수 있다', async () => {
  Object.defineProperty(navigator, 'credentials', {
    configurable: true,
    value: { create: () => Promise.reject(new DOMException('취소', 'NotAllowedError')) },
  });
  renderSignup();
  await screen.findByLabelText('이메일');
  type('초대 코드', 'INVITE-ABC');
  await verifyEmail();
  type('조직 이름', '하람 공방');
  type('내 표시 이름', '정하람');
  screen.getByLabelText('이용약관에 동의합니다').click();
  screen.getByLabelText('만 14세 이상입니다').click();
  screen.getByRole('button', { name: '가입' }).click();
  (await screen.findByRole('button', { name: '소유자 계정 패스키 등록' })).click();

  expect(await screen.findByRole('alert')).toHaveTextContent('패스키를 등록하지 못했습니다');
  expect(calls()).not.toContain('POST /api/v1/auth/passkeys');
  await waitFor(() =>
    expect(screen.getByRole('button', { name: '소유자 계정 패스키 등록' })).toBeEnabled(),
  );
  expect(screen.getByRole('button', { name: '가입 처음부터 다시' })).toBeInTheDocument();
});

test('가입이 끊기면 같은 요청 번호로 다시 보낸다', async () => {
  renderSignup();
  await screen.findByLabelText('이메일');
  type('초대 코드', 'INVITE-ABC');
  await verifyEmail();
  type('조직 이름', '하람 공방');
  type('내 표시 이름', '정하람');
  screen.getByLabelText('이용약관에 동의합니다').click();
  screen.getByLabelText('만 14세 이상입니다').click();

  // 응답 없이 끊김
  const working = client.defaults.adapter;
  client.defaults.adapter = (config) => {
    if (config.url === '/api/v1/auth/signup') {
      seen.push({ call: 'POST 끊김', body: {}, key: config.headers.get('Idempotency-Key') });
      return Promise.reject(new AxiosError('Network Error', 'ERR_NETWORK', config));
    }
    return (working as AxiosAdapter)(config);
  };
  screen.getByRole('button', { name: '가입' }).click();
  expect(await screen.findByRole('alert')).toHaveTextContent('가입하지 못했습니다');

  client.defaults.adapter = working;
  screen.getByRole('button', { name: '가입' }).click();
  await screen.findByRole('heading', { name: '소유자 계정 패스키 등록' });

  const first = seen.find((item) => item.call === 'POST 끊김')!;
  const second = seen.find((item) => item.call === 'POST /api/v1/auth/signup')!;
  expect(second.key).toBe(first.key);
});

test('동의 기록 줄 — 선택 동의는 꺼도 거부로 남는다', () => {
  const consents = buildConsents({ terms: 3, privacy: 2 }, true);
  expect(consents).toHaveLength(4);
  expect(consents[0]).toEqual({
    item: '이용약관 동의',
    legal_kind: '이용약관',
    legal_version: 3,
    choice: '동의',
  });
  expect(consents[3].choice).toBe('동의');
  expect(buildConsents({ terms: 3, privacy: 2 }, false)[3].choice).toBe('거부');
});

test('# 조각에서 코드를 읽는다', () => {
  expect(readFragmentCode('#INVITE-ABC')).toBe('INVITE-ABC');
  expect(readFragmentCode('')).toBeNull();
  expect(readFragmentCode('#')).toBeNull();
});

async function readyJoin() {
  renderSignup();
  await screen.findByLabelText('이메일');
  type('초대 코드', 'INVITE-ABC');
  await verifyEmail();
  type('조직 이름', '하람 공방');
  type('내 표시 이름', '정하람');
  fireEvent.click(screen.getByLabelText('이용약관에 동의합니다'));
  fireEvent.click(screen.getByLabelText('만 14세 이상입니다'));
}

test('가입 하루 상한 429는 서버의 이유·재시도 시간을 알리고 입력을 지키며 다음 단계로 가지 않는다', async () => {
  await readyJoin();
  fail['POST /api/v1/auth/signup'] = 429;
  problem = {
    type: 'https://mlaa.dev/problems/rate_limited',
    detail: '오늘 가입 상한에 닿았습니다',
  };
  retryAfter = '30';
  fireEvent.click(screen.getByRole('button', { name: '가입' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('오늘 가입 상한에 닿았습니다');
  expect(screen.getByRole('alert')).toHaveTextContent('30초 뒤에 다시 시도');
  expect(screen.getByLabelText('조직 이름')).toHaveValue('하람 공방');
  expect(screen.queryByRole('heading', { name: '소유자 계정 패스키 등록' })).toBeNull();
});

test('[0019 16-3] 가입 하루 상한 429의 기다림이 길면 초가 아니라 시간 · 분으로 알린다', async () => {
  await readyJoin();
  fail['POST /api/v1/auth/signup'] = 429;
  problem = { type: 'https://mlaa.dev/problems/rate_limited' };
  retryAfter = '45000';
  fireEvent.click(screen.getByRole('button', { name: '가입' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('12시간 30분 뒤에 다시 시도');
  expect(screen.getByRole('alert')).not.toHaveTextContent('45000');
});

test('[0019 16-3] 인증번호 보내기 한도 429는 몇 분 뒤 다시 받을 수 있는지 알린다', async () => {
  renderSignup();
  await screen.findByLabelText('이메일');
  type('초대 코드', 'INVITE-ABC');
  type('이메일', 'haram@example.com');
  fail['POST /api/v1/auth/email-codes'] = 429;
  problem = { type: 'https://mlaa.dev/problems/rate_limited' };
  retryAfter = '1500';
  fireEvent.click(screen.getByRole('button', { name: '번호 받기' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('25분 뒤에 다시 시도');
});

test('[0019 16-3] 429에 다시 할 수 있는 때가 없으면 지금 글 그대로 알린다', async () => {
  await readyJoin();
  fail['POST /api/v1/auth/signup'] = 429;
  problem = { type: 'https://mlaa.dev/problems/rate_limited' };
  fireEvent.click(screen.getByRole('button', { name: '가입' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('잠시 뒤 다시 시도해 주세요');
});

test('가입 503은 잠시 뒤 재시도를 안내하고 입력을 남긴다', async () => {
  await readyJoin();
  fail['POST /api/v1/auth/signup'] = 503;
  problem = { type: 'https://mlaa.dev/problems/temporarily_unavailable' };
  fireEvent.click(screen.getByRole('button', { name: '가입' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('잠시 뒤 다시 시도해 주세요');
  expect(screen.getByLabelText('내 표시 이름')).toHaveValue('정하람');
});

test('가입 응답의 원천 JSON Pointer 오류를 해당 입력 칸에 붙인다', async () => {
  await readyJoin();
  fail['POST /api/v1/auth/signup'] = 422;
  problem = {
    type: 'https://mlaa.dev/problems/value_check_failed',
    errors: [
      { field: '/organization_name', code: 'invalid', message: '조직 이름을 확인해 주세요' },
    ],
  };
  fireEvent.click(screen.getByRole('button', { name: '가입' }));
  expect(await screen.findByText('조직 이름을 확인해 주세요')).toBeInTheDocument();
  expect(screen.getByLabelText('조직 이름')).toHaveAttribute('aria-invalid', 'true');
  expect(screen.getByLabelText('내 표시 이름')).not.toHaveAttribute('aria-invalid', 'true');
});
