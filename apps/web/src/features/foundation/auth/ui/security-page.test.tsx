import { createHash, webcrypto } from 'node:crypto';
import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { AxiosError, AxiosHeaders, type AxiosAdapter } from 'axios';
import { createRoutesStub } from 'react-router';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { client } from '../../../../shared/api/client';
import { createQueryClient } from '../../../../shared/api/query-client';
import { SecurityPage } from './security-page';

const originalCredentials = navigator.credentials;
const originalAdapter = client.defaults.adapter;

const KEY_A = '019ac0de-0000-7000-8000-0000000000a1';
const KEY_B = '019ac0de-0000-7000-8000-0000000000b2';
const EMPTY_DIGEST = createHash('sha256').update('{}').digest('hex');

let seen: Array<{ call: string; body: Record<string, unknown>; key: unknown }> = [];
let items: Array<Record<string, unknown>> = [];
let fail: Record<string, { status: number; detail?: string }> = {};
let challenges = 0;

const adapter: AxiosAdapter = (config) => {
  const [path] = (config.url ?? '').split('?');
  const call = `${config.method?.toUpperCase()} ${path}`;
  const body = typeof config.data === 'string' && config.data ? JSON.parse(config.data) : {};
  seen.push({ call, body, key: config.headers.get('Idempotency-Key') });
  const ok = (status: number, data: unknown) =>
    Promise.resolve({ status, statusText: '', data, headers: {}, config });
  const failed = fail[call];
  if (failed) {
    return Promise.reject(
      new AxiosError('실패', 'ERR_BAD_REQUEST', config, null, {
        status: failed.status,
        statusText: '',
        data: { title: '거부', status: failed.status, detail: failed.detail },
        headers: new AxiosHeaders(),
        config,
      }),
    );
  }
  switch (call) {
    case 'GET /api/v1/me':
      return ok(200, { id: 'me', kind: '작업', member_name: '문예린', org_name: '가람 연구소' });
    case 'GET /api/v1/me/passkeys':
      return ok(200, { items });
    case 'POST /api/v1/approval-challenges':
      challenges += 1;
      return ok(201, {
        id: `ch-${challenges}`,
        expires_at: '2099-01-01T00:00:00Z',
        public_key: { challenge: 'AQID', rpId: 'localhost', userVerification: 'required' },
      });
    case 'POST /api/v1/approvals':
      return ok(201, { id: `apr-${challenges}`, approved_at: '2026-12-02T00:00:00Z' });
    case 'POST /api/v1/me/passkeys/options':
      return ok(200, {
        ceremony_id: 'cer-1',
        expires_at: '2099-01-01T00:00:00Z',
        public_key: {
          challenge: 'AQID',
          rp: { id: 'localhost', name: 'MLAA' },
          user: { id: 'BAU', name: 'me@example.com', displayName: '문예린' },
          pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
          excludeCredentials: [{ type: 'public-key', id: 'AQ' }],
        },
      });
    case 'POST /api/v1/me/passkeys':
      items = [
        ...items,
        {
          id: KEY_B,
          kind: '패스키',
          label: body.device_label,
          synced: false,
          added_at: '2026-12-02T05:00:00Z',
        },
      ];
      return ok(201, { authenticator_id: KEY_B });
    case `POST /api/v1/me/passkeys/${KEY_A}/remove`:
      items = items.map((item) =>
        item.id === KEY_A ? { ...item, removed_at: '2026-12-02T06:00:00Z' } : item,
      );
      return ok(200, { id: KEY_A });
    default:
      return Promise.reject(new Error(`모르는 호출 ${call}`));
  }
};

const assertion = {
  id: 'cred',
  rawId: new Uint8Array([1]).buffer,
  type: 'public-key',
  getClientExtensionResults: () => ({}),
  response: {
    clientDataJSON: new Uint8Array([2]).buffer,
    authenticatorData: new Uint8Array([3]).buffer,
    signature: new Uint8Array([4]).buffer,
    userHandle: null,
  },
};
const attestation = {
  id: 'new',
  rawId: new Uint8Array([9]).buffer,
  type: 'public-key',
  authenticatorAttachment: 'platform',
  getClientExtensionResults: () => ({}),
  response: {
    clientDataJSON: new Uint8Array([2]).buffer,
    attestationObject: new Uint8Array([5]).buffer,
    getTransports: () => ['internal'],
  },
};
let create = vi.fn(async (): Promise<unknown> => attestation);

beforeEach(() => {
  seen = [];
  fail = {};
  challenges = 0;
  items = [
    {
      id: KEY_A,
      kind: '패스키',
      synced: true,
      added_at: '2026-12-01T01:00:00Z',
      last_used: '2026-12-02T01:00:00Z',
    },
  ];
  create = vi.fn(async (): Promise<unknown> => attestation);
  Object.defineProperty(crypto, 'subtle', { configurable: true, value: webcrypto.subtle });
  Object.defineProperty(navigator, 'credentials', {
    configurable: true,
    value: { get: vi.fn(async () => assertion), create },
  });
  client.defaults.adapter = adapter;
});

afterEach(() => {
  client.defaults.adapter = originalAdapter;
  Object.defineProperty(navigator, 'credentials', {
    configurable: true,
    value: originalCredentials,
  });
});

async function renderPage() {
  const Stub = createRoutesStub([{ path: '/me/security', Component: SecurityPage }]);
  render(
    <QueryClientProvider client={createQueryClient()}>
      <Stub initialEntries={['/me/security']} />
    </QueryClientProvider>,
  );
  // 목록을 다 읽을 때까지(그 전에는 표가 뼈대이고 더하기 단추가 꺼져 있다)
  await screen.findByText('여러 기기에 동기화');
}

const calls = () => seen.map((item) => item.call);

test('내 패스키 — 기기 이름 · 종류 · 등록한 때 · 마지막으로 쓴 때, 마지막 하나는 지우지 못함', async () => {
  await renderPage();
  const table = await screen.findByRole('table', { name: '패스키' });
  const row = within(table).getAllByRole('row')[1];
  expect(row).toHaveTextContent('이름 없음');
  expect(row).toHaveTextContent('여러 기기에 동기화');
  expect(row).toHaveTextContent('마지막 하나라 지울 수 없음');
  expect(within(row).queryByRole('button', { name: /지우기/ })).toBeNull();
  expect(screen.getByText('문예린 · 발급받은 계정 · 가람 연구소')).toBeInTheDocument();
  expect(screen.getByRole('table', { name: '바뀐 일' })).toHaveTextContent(
    '패스키 「이름 없음」를 더함',
  );
});

test('패스키 더하기 — 다시 확인 먼저, 그 뒤 기기 창, 승인과 기기 이름을 함께 저장', async () => {
  await renderPage();
  fireEvent.click(await screen.findByRole('button', { name: '패스키 더하기' }));
  expect(screen.getByText(/같은 PC의 에이전트도/)).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText(/기기 이름/), { target: { value: ' 발표 노트북 ' } });
  fireEvent.click(screen.getByRole('button', { name: '패스키 등록' }));
  await screen.findByText('패스키를 더했습니다');

  expect(calls().filter((c) => c.startsWith('POST'))).toEqual([
    'POST /api/v1/approval-challenges',
    'POST /api/v1/approvals',
    'POST /api/v1/me/passkeys/options',
    'POST /api/v1/me/passkeys',
  ]);
  expect(seen.find((s) => s.call === 'POST /api/v1/approval-challenges')?.body).toEqual({
    target_kind: '확인 수단 추가·삭제',
    target_version: 1,
    request_digest: EMPTY_DIGEST,
  });
  const saved = seen.find((s) => s.call === 'POST /api/v1/me/passkeys');
  expect(saved?.body).toMatchObject({
    ceremony_id: 'cer-1',
    approval_id: 'apr-1',
    device_label: '발표 노트북',
  });
  expect(create).toHaveBeenCalledTimes(1);
  const table = await screen.findByRole('table', { name: '패스키' });
  await waitFor(() => expect(within(table).getAllByRole('row')).toHaveLength(3));
  expect(table).toHaveTextContent('발표 노트북');
  expect(table).toHaveTextContent('이 기기 전용');
});

test('다시 확인을 마치지 못하면 기기 창을 띄우지 않는다', async () => {
  Object.defineProperty(navigator, 'credentials', {
    configurable: true,
    value: {
      get: vi.fn(async () => {
        throw new DOMException('취소', 'NotAllowedError');
      }),
      create,
    },
  });
  await renderPage();
  fireEvent.click(await screen.findByRole('button', { name: '패스키 더하기' }));
  fireEvent.click(screen.getByRole('button', { name: '패스키 등록' }));
  await screen.findByText(/이미 등록된 패스키로 다시 확인하지 못했습니다/);
  expect(create).not.toHaveBeenCalled();
  expect(calls()).not.toContain('POST /api/v1/me/passkeys/options');
});

test('기기에 이미 이 계정의 패스키가 있으면 까닭을 보이고 저장하지 않는다', async () => {
  create = vi.fn(async () => {
    throw new DOMException('있음', 'InvalidStateError');
  });
  Object.defineProperty(navigator, 'credentials', {
    configurable: true,
    value: { get: vi.fn(async () => assertion), create },
  });
  await renderPage();
  fireEvent.click(await screen.findByRole('button', { name: '패스키 더하기' }));
  fireEvent.click(screen.getByRole('button', { name: '패스키 등록' }));
  await screen.findByText(/이 기기에는 이미 이 계정의 패스키가 있습니다/);
  expect(calls()).not.toContain('POST /api/v1/me/passkeys');
});

test('지우기 — 남는 수를 보이고 한 번 확인한 뒤, 그 패스키에 묶인 다시 확인으로 지운다', async () => {
  items.push({
    id: KEY_B,
    kind: '패스키',
    label: '노트북',
    synced: false,
    added_at: '2026-12-02T03:00:00Z',
  });
  await renderPage();
  fireEvent.click(await screen.findByRole('button', { name: '이름 없음 지우기' }));
  const ask = screen.getByRole('group', {
    name: /「이름 없음」 패스키를 지웁니다. 남는 패스키 1개/,
  });
  fireEvent.click(within(ask).getByRole('button', { name: '지우기' }));
  await screen.findByText('패스키를 지웠습니다');
  expect(seen.find((s) => s.call === 'POST /api/v1/approval-challenges')?.body).toEqual({
    target_kind: '확인 수단 추가·삭제',
    target_id: KEY_A,
    target_version: 1,
    request_digest: EMPTY_DIGEST,
  });
  expect(seen.find((s) => s.call.endsWith('/remove'))?.body).toEqual({ approval_id: 'apr-1' });
  await waitFor(() =>
    expect(screen.getByRole('table', { name: '바뀐 일' })).toHaveTextContent(
      '패스키 「이름 없음」를 지움',
    ),
  );
});

test('서버가 지우기를 거부하면 까닭을 그대로 보인다', async () => {
  items.push({
    id: KEY_B,
    kind: '패스키',
    label: '노트북',
    synced: false,
    added_at: '2026-12-02T03:00:00Z',
  });
  fail[`POST /api/v1/me/passkeys/${KEY_A}/remove`] = {
    status: 422,
    detail: '마지막 하나 남은 패스키는 지울 수 없습니다 — 다른 패스키를 먼저 더해 주세요',
  };
  await renderPage();
  fireEvent.click(await screen.findByRole('button', { name: '이름 없음 지우기' }));
  fireEvent.click(
    within(screen.getByRole('group', { name: /남는 패스키/ })).getByRole('button', {
      name: '지우기',
    }),
  );
  await screen.findByText(/마지막 하나 남은 패스키는 지울 수 없습니다/);
});
