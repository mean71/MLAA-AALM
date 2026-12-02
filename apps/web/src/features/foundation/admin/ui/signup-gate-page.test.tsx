import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { type AxiosAdapter } from 'axios';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { client } from '../../../../shared/api/client';
import type { OpsServiceControls } from '../../../../shared/api/generated/types.gen';
import { createQueryClient } from '../../../../shared/api/query-client';
import { canonical, raises } from '../model/gate';
import { SignupGatePage } from './signup-gate-page';

let state: OpsServiceControls;
/** 서비스 범위의 내 유효 권한 */
let actions: string[] = [];
let seen: Array<{ call: string; body: Record<string, unknown> }> = [];
const originalAdapter = client.defaults.adapter;

const adapter: AxiosAdapter = (config) => {
  const [path] = (config.url ?? '').split('?');
  const call = `${config.method?.toUpperCase()} ${path}`;
  seen.push({ call, body: typeof config.data === 'string' ? JSON.parse(config.data) : {} });
  const ok = (data: unknown) =>
    Promise.resolve({ status: 200, statusText: '', data, headers: {}, config });
  if (call === 'GET /api/v1/me/permissions') {
    return ok({ scope_kind: '서비스', authz_version: 1, actions });
  }
  if (call === 'GET /api/v1/ops/service-controls') {
    return ok(state);
  }
  if (call === 'GET /api/v1/public/legal-documents') {
    return ok({
      kind: '이용약관',
      version: 1,
      effective_at: '2026-12-01T00:00:00Z',
      body: '첫 판',
      history: [{ version: 1, effective_at: '2026-12-01T00:00:00Z' }],
    });
  }
  if (call.startsWith('PUT /api/v1/ops/service-controls/')) {
    return ok({ event_id: '019ac0de-0000-7000-8000-0000000000e1', at: '2026-12-02T01:00:00Z' });
  }
  return ok({});
};

beforeEach(() => {
  seen = [];
  actions = ['P-OP-INVITE', 'P-OP-SERVICE-CONTROL', 'P-OP-LEGAL-DOC'];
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
  client.defaults.adapter = adapter;
});

afterEach(() => {
  client.defaults.adapter = originalAdapter;
});

function open() {
  render(
    <QueryClientProvider client={createQueryClient()}>
      <SignupGatePage />
    </QueryClientProvider>,
  );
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
  const put = seen.find((s) => s.call === 'PUT /api/v1/ops/service-controls/signup-gate');
  expect(put?.body).toEqual({ base_value: '열림', value: '초대만', reason: '남용 의심' });
  expect(seen.some((s) => s.call === 'POST /api/v1/approval-challenges')).toBe(false);
});

test('열림으로 바꿀 때 확인 창에는 일어나는 일과 사유, 패스키로 바꾸기만 있다', async () => {
  state = { ...state, gate: { value: '닫힘', effective: '닫힘' } };
  open();
  fireEvent.click(await screen.findByRole('button', { name: '편집' }, { timeout: 5000 }));
  fireEvent.click(screen.getByLabelText('열림 — 초대 없이 가입'));
  fireEvent.change(screen.getByLabelText('사유'), { target: { value: '가입 받기' } });
  fireEvent.click(screen.getByRole('button', { name: '저장' }));

  const confirm = (await screen.findByRole('heading', { name: '바꾸기 전 확인' })).closest(
    'section',
  ) as HTMLElement;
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
