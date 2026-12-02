import { createHash, webcrypto } from 'node:crypto';
import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { AxiosError, AxiosHeaders, type AxiosAdapter } from 'axios';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { client } from '../../../../shared/api/client';
import type { OpsServiceControls } from '../../../../shared/api/generated/types.gen';
import { createQueryClient } from '../../../../shared/api/query-client';
import { canonical, raises } from '../model/gate';
import { SignupGatePage } from './signup-gate-page';

let state: OpsServiceControls;
/** 서비스 범위의 내 유효 권한 */
let actions: string[] = [];
let seen: Array<{ call: string; body: Record<string, unknown>; key: unknown }> = [];
let fail: Record<string, number> = {};
const originalAdapter = client.defaults.adapter;
const originalCredentials = navigator.credentials;
const SAVE = 'PUT /api/v1/ops/service-controls';

const adapter: AxiosAdapter = (config) => {
  const [path] = (config.url ?? '').split('?');
  const call = `${config.method?.toUpperCase()} ${path}`;
  seen.push({
    call,
    body: typeof config.data === 'string' && config.data ? JSON.parse(config.data) : {},
    key: config.headers.get('Idempotency-Key'),
  });
  const ok = (data: unknown) =>
    Promise.resolve({ status: 200, statusText: '', data, headers: {}, config });
  if (fail[call]) {
    return Promise.reject(
      new AxiosError('실패', 'ERR_BAD_REQUEST', config, null, {
        status: fail[call],
        statusText: '',
        data: { title: '그 사이 다른 바꿈이 있었습니다', code: 'version_conflict' },
        headers: new AxiosHeaders(),
        config,
      }),
    );
  }
  switch (call) {
    case 'GET /api/v1/me/permissions':
      return ok({ scope_kind: '서비스', authz_version: 1, actions });
    case 'GET /api/v1/public/legal-documents':
      return ok({
        kind: '이용약관',
        version: 1,
        effective_at: '2026-12-01T00:00:00Z',
        body: '첫 판',
        history: [{ version: 1, effective_at: '2026-12-01T00:00:00Z' }],
      });
    case 'GET /api/v1/ops/service-controls':
      return ok(state);
    case SAVE:
      return ok({ events: [], at: '2026-12-02T01:00:00Z' });
    case 'POST /api/v1/approval-challenges':
      return ok({
        id: 'challenge-1',
        public_key: { challenge: 'AQID', rpId: 'localhost', userVerification: 'required' },
      });
    case 'POST /api/v1/approvals':
      return ok({ id: '019ac0de-0000-7000-8000-0000000000c1' });
    default:
      return ok({});
  }
};

beforeEach(() => {
  seen = [];
  actions = ['P-OP-INVITE', 'P-OP-SERVICE-CONTROL', 'P-OP-LEGAL-DOC'];
  fail = {};
  state = {
    gate: { value: '열림', effective: '열림' },
    signup: { limit: '20', today: 3, reached_today: false },
    code: { limit: '100', today: 100, reached_today: true },
    history: [
      {
        id: '019ac0de-0000-7000-8000-0000000000a1',
        control: '가입 문',
        previous: '닫힘',
        value: '열림',
        reason: '공개 시범',
        changed_by: '운영 담당',
        at: '2026-12-01T01:00:00Z',
      },
    ],
  };
  Object.defineProperty(crypto, 'subtle', { configurable: true, value: webcrypto.subtle });
  Object.defineProperty(navigator, 'credentials', {
    configurable: true,
    value: {
      get: vi.fn(async () => ({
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
      })),
    },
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

function open() {
  render(
    <QueryClientProvider client={createQueryClient()}>
      <SignupGatePage />
    </QueryClientProvider>,
  );
}

const calls = (call: string) => seen.filter((item) => item.call === call);

/** 편집을 열고 가입 문 · 두 상한 · 사유를 적은 뒤 확인 창까지 간다 */
async function editTo(input: { door?: string; signup?: string; code?: string; reason: string }) {
  fireEvent.click(await screen.findByRole('button', { name: '편집' }, { timeout: 5000 }));
  if (input.door) fireEvent.click(screen.getByLabelText(input.door));
  if (input.signup)
    fireEvent.change(screen.getByLabelText('하루 가입 상한'), { target: { value: input.signup } });
  if (input.code)
    fireEvent.change(screen.getByLabelText('인증번호 하루 상한'), {
      target: { value: input.code },
    });
  fireEvent.change(screen.getByLabelText('사유'), { target: { value: input.reason } });
  fireEvent.click(screen.getByRole('button', { name: '저장' }));
  return (await screen.findByRole('heading', { name: '바꾸기 전 확인' })).closest(
    'section',
  ) as HTMLElement;
}

test('가입 문 · 오늘 가입 수 · 오늘 보낸 인증번호와 마지막 바꿈을 보인다 — 인증번호 상한에 닿은 날을 표시한다', async () => {
  open();

  expect(
    await screen.findByText('열림 — 초대 없이 가입', {}, { timeout: 5000 }),
  ).toBeInTheDocument();
  expect(screen.getByText('3 / 20')).toBeInTheDocument();
  expect(screen.getByText('100 / 100')).toBeInTheDocument();
  expect(screen.getByText('오늘 상한에 닿음')).toBeInTheDocument();
  const history = screen.getByRole('table', { name: '마지막 바꿈' });
  expect(within(history).getByText('닫힘 → 열림')).toBeInTheDocument();
  expect(within(history).getByText('운영 담당')).toBeInTheDocument();
});

test('마지막 바꿈은 쪽으로 나눠 보인다 — 한 쪽 열 줄', async () => {
  state = {
    ...state,
    history: Array.from({ length: 12 }, (_, index) => ({
      id: `019ac0de-0000-7000-8000-0000000001${String(index).padStart(2, '0')}`,
      control: '하루 가입 상한' as const,
      previous: String(index),
      value: String(index + 1),
      reason: `바꿈 ${index + 1}`,
      changed_by: '운영 담당',
      at: '2026-12-01T01:00:00Z',
    })),
  };
  open();

  const history = await screen.findByRole('table', { name: '마지막 바꿈' }, { timeout: 5000 });
  expect(within(history).getAllByRole('row')).toHaveLength(11);
  expect(screen.getByText('12건 가운데 1–10')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: '다음 쪽' }));
  expect(within(history).getAllByRole('row')).toHaveLength(3);
  expect(within(history).getByText('바꿈 12')).toBeInTheDocument();
});

test('초대만으로 낮추기는 사유를 적고 확인하면 패스키 없이 바로 바꾼다', async () => {
  open();
  fireEvent.click(await screen.findByRole('button', { name: '편집' }, { timeout: 5000 }));
  fireEvent.click(screen.getByLabelText('초대만 — 가입 초대로만 가입'));
  fireEvent.click(screen.getByRole('button', { name: '저장' }));
  expect(await screen.findByText('사유를 적어 주세요')).toBeInTheDocument();

  fireEvent.change(screen.getByLabelText('사유'), { target: { value: ' 남용 의심 ' } });
  fireEvent.click(screen.getByRole('button', { name: '저장' }));
  expect(await screen.findByRole('heading', { name: '바꾸기 전 확인' })).toBeInTheDocument();
  expect(
    screen.getAllByText(/가입 문: 열림 → 초대만 — 지금 로그인으로 바로 바뀝니다/),
  ).not.toHaveLength(0);
  fireEvent.click(screen.getByRole('button', { name: '바꾸기' }));

  expect(await screen.findByText('바꿨습니다', {}, { timeout: 5000 })).toBeInTheDocument();
  expect(calls(SAVE)).toHaveLength(1);
  expect(calls(SAVE)[0]?.body).toEqual({
    changes: [{ control: 'signup-gate', base_value: '열림', value: '초대만' }],
    reason: '남용 의심',
  });
  expect(calls('POST /api/v1/approval-challenges')).toHaveLength(0);
});

test('칸 셋을 함께 바꿔도 패스키는 한 번만 묻고 쓰기도 한 번이다 — 승인은 묶음 전체에 묶인다', async () => {
  state = { ...state, gate: { value: '닫힘', effective: '닫힘' } };
  open();
  const confirm = await editTo({
    door: '열림 — 초대 없이 가입',
    signup: '50',
    code: '80',
    reason: '공개 준비',
  });
  fireEvent.click(within(confirm).getByRole('button', { name: '패스키로 바꾸기' }));

  expect(await screen.findByText('바꿨습니다', {}, { timeout: 5000 })).toBeInTheDocument();
  expect(navigator.credentials.get).toHaveBeenCalledTimes(1);
  expect(calls('POST /api/v1/approval-challenges')).toHaveLength(1);
  expect(calls('POST /api/v1/approvals')).toHaveLength(1);
  expect(calls(SAVE)).toHaveLength(1);
  expect(seen.some((item) => item.call.startsWith(SAVE + '/'))).toBe(false);
  expect(calls(SAVE)[0]?.body).toEqual({
    changes: [
      { control: 'signup-gate', base_value: '닫힘', value: '열림' },
      { control: 'signup-daily-limit', base_value: '20', value: '50' },
      { control: 'code-daily-limit', base_value: '100', value: '80' },
    ],
    reason: '공개 준비',
    approval_id: '019ac0de-0000-7000-8000-0000000000c1',
  });
  // 지문은 서버가 다시 적는 꼴과 같다 — 줄마다 열쇠 차례, 줄은 보낸 차례
  const inputs =
    '{"changes":[{"base_value":"닫힘","control":"가입 문","value":"열림"},' +
    '{"base_value":"20","control":"하루 가입 상한","value":"50"},' +
    '{"base_value":"100","control":"인증번호 하루 상한","value":"80"}],"reason":"공개 준비"}';
  expect(calls('POST /api/v1/approval-challenges')[0]?.body).toEqual({
    target_kind: '운영 제어',
    target_version: 1,
    request_digest: createHash('sha256').update(inputs).digest('hex'),
  });
});

test('패스키 확인을 마치지 못하면 쓰기를 보내지 않고 확인 창과 적은 값이 남는다', async () => {
  state = { ...state, gate: { value: '닫힘', effective: '닫힘' } };
  vi.mocked(navigator.credentials.get).mockRejectedValueOnce(
    new DOMException('취소', 'NotAllowedError'),
  );
  open();
  const confirm = await editTo({
    door: '열림 — 초대 없이 가입',
    signup: '10',
    reason: '공개 준비',
  });
  fireEvent.click(within(confirm).getByRole('button', { name: '패스키로 바꾸기' }));

  expect(await within(confirm).findByRole('alert')).toHaveTextContent('바꾸지 못했습니다');
  expect(calls(SAVE)).toHaveLength(0);
  expect(within(confirm).getByText('공개 준비')).toBeInTheDocument();
});

test('서버가 묶음을 거부하면 까닭을 보이고 다시 보낼 때 새 요청 번호와 새 확인을 쓴다', async () => {
  state = { ...state, gate: { value: '닫힘', effective: '닫힘' } };
  fail[SAVE] = 409;
  open();
  const confirm = await editTo({ door: '열림 — 초대 없이 가입', reason: '공개 준비' });
  fireEvent.click(within(confirm).getByRole('button', { name: '패스키로 바꾸기' }));
  expect(await within(confirm).findByRole('alert')).toHaveTextContent(
    '그 사이 다른 바꿈이 있었습니다',
  );

  fail = {};
  fireEvent.click(within(confirm).getByRole('button', { name: '패스키로 바꾸기' }));
  expect(await screen.findByText('바꿨습니다', {}, { timeout: 5000 })).toBeInTheDocument();
  expect(calls(SAVE)).toHaveLength(2);
  expect(calls(SAVE)[0]?.key).not.toEqual(calls(SAVE)[1]?.key);
  expect(navigator.credentials.get).toHaveBeenCalledTimes(2);
});

test('열림으로 바꿀 때 확인 창에는 일어나는 일과 사유, 패스키로 바꾸기만 있다', async () => {
  state = { ...state, gate: { value: '닫힘', effective: '닫힘' } };
  open();
  const confirm = await editTo({ door: '열림 — 초대 없이 가입', reason: '가입 받기' });
  expect(
    within(confirm).getByText(/가입 문: 닫힘 → 열림 — 본인 패스키로 다시 확인합니다/),
  ).toBeInTheDocument();
  expect(within(confirm).getByText('가입 받기')).toBeInTheDocument();
  const apply = within(confirm).getByRole('button', { name: '패스키로 바꾸기' });
  expect(apply).not.toHaveAttribute('aria-disabled');
  expect(within(confirm).queryAllByRole('radiogroup')).toHaveLength(0);
  expect(within(confirm).queryAllByRole('textbox')).toHaveLength(0);
  expect(screen.queryByRole('tab', { name: /관문/ })).toBeNull();
});

test('탭마다 그 탭의 행위로 판정한다 — 고지 문서 게시만 받은 계정은 고지 문서 탭만 보고 가입 문을 읽지 않는다', async () => {
  actions = ['P-OP-LEGAL-DOC'];
  open();

  expect(
    await screen.findByRole('heading', { name: '고지 문서' }, { timeout: 5000 }),
  ).toBeInTheDocument();
  expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual(['고지 문서']);
  expect(screen.getByRole('button', { name: '새 버전 올리기' })).toBeInTheDocument();
  expect(seen.map((s) => s.call)).not.toContain('GET /api/v1/ops/service-controls');
});

test('받은 탭이 하나도 없으면 권한 없음 안내만 보인다', async () => {
  actions = [];
  open();

  expect(
    await screen.findByText(
      '서비스 관리 권한이 없는 계정에는 이 화면과 메뉴가 보이지 않습니다.',
      {},
      { timeout: 5000 },
    ),
  ).toBeInTheDocument();
  expect(screen.queryAllByRole('tab')).toHaveLength(0);
});

test('방향 · 지문 글의 계산', () => {
  expect(raises('gate', '닫힘', '초대만')).toBe(true);
  expect(raises('gate', '열림', '초대만')).toBe(false);
  expect(raises('signup', '20', '15')).toBe(false);
  expect(raises('code', '50', '300')).toBe(true);
  expect(canonical({ value: '열림', base_value: '닫힘', reason: '가입 받기' })).toBe(
    '{"base_value":"닫힘","reason":"가입 받기","value":"열림"}',
  );
});
