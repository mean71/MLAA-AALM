import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { type AxiosAdapter } from 'axios';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { client } from '../../../../shared/api/client';
import type { OpsServiceControls } from '../../../../shared/api/generated/types.gen';
import { createQueryClient } from '../../../../shared/api/query-client';
import { canonical, gateProblems, raises, type GateDraft } from '../model/gate';
import { SignupGatePage } from './signup-gate-page';

const CHECKLIST = [
  { gate: 'abuse', name: '남용 · 비용 방어', criterion: '차단과 안내가 동작한다', reducible: true },
  { gate: 'legal', name: '법적 고지 · 동의', criterion: '본문이 게시된다', reducible: false },
];

let state: OpsServiceControls;
let seen: Array<{ call: string; body: Record<string, unknown> }> = [];
const originalAdapter = client.defaults.adapter;

const adapter: AxiosAdapter = (config) => {
  const [path] = (config.url ?? '').split('?');
  const call = `${config.method?.toUpperCase()} ${path}`;
  seen.push({ call, body: typeof config.data === 'string' ? JSON.parse(config.data) : {} });
  const ok = (data: unknown) =>
    Promise.resolve({ status: 200, statusText: '', data, headers: {}, config });
  if (call === 'GET /api/v1/ops/service-controls') {
    return ok(state);
  }
  if (call.startsWith('PUT /api/v1/ops/service-controls/')) {
    return ok({ event_id: '019ac0de-0000-7000-8000-0000000000e1', at: '2026-12-02T01:00:00Z' });
  }
  return ok({});
};

beforeEach(() => {
  seen = [];
  state = {
    gate: { value: '열림', effective: '열림', public_approved: true },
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
    gate_checklist: CHECKLIST,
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

test('열림으로 바꿀 때는 확인 목록을 다 채워야 확인 단추가 켜지고, 줄일 수 없는 관문에는 줄임이 없다', async () => {
  state = { ...state, gate: { value: '닫힘', effective: '닫힘', public_approved: false } };
  open();
  fireEvent.click(await screen.findByRole('button', { name: '편집' }, { timeout: 5000 }));
  fireEvent.click(screen.getByLabelText('열림 — 초대 없이 가입'));
  fireEvent.change(screen.getByLabelText('사유'), { target: { value: '공개 시범' } });
  fireEvent.click(screen.getByRole('button', { name: '저장' }));

  expect(
    await screen.findByRole('heading', { name: '공개 전 관문 확인 목록' }),
  ).toBeInTheDocument();
  const apply = screen.getByRole('button', { name: '패스키로 바꾸기' });
  expect(apply).toHaveAttribute('aria-disabled', 'true');
  expect(screen.getByText('확인 목록에서 채우지 않은 줄이 3개 있습니다')).toBeInTheDocument();

  const legal = screen.getByRole('radiogroup', { name: '법적 고지 · 동의 결과' });
  expect(within(legal).queryByLabelText('줄임')).toBeNull();
  fireEvent.click(within(legal).getByLabelText('통과'));
  const abuse = screen.getByRole('radiogroup', { name: '남용 · 비용 방어 결과' });
  fireEvent.click(within(abuse).getByLabelText('줄임'));
  expect(screen.getByLabelText('책임자')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('검증한 배포 버전'), { target: { value: 'v1.0.0' } });
  await waitFor(() =>
    expect(screen.getByText('확인 목록에서 채우지 않은 줄이 1개 있습니다')).toBeInTheDocument(),
  );
  fireEvent.click(apply);
  expect(seen.some((s) => s.call.startsWith('PUT'))).toBe(false);
});

test('방향 · 빈 곳 · 지문 글의 계산', () => {
  expect(raises('gate', '닫힘', '초대만')).toBe(true);
  expect(raises('gate', '열림', '초대만')).toBe(false);
  expect(raises('signup', '20', '15')).toBe(false);
  expect(raises('code', '50', '300')).toBe(true);
  const row = (patch: Partial<GateDraft>): GateDraft => ({
    gate: 'abuse',
    result: '줄임',
    done: '한 것',
    risk: '위험',
    owner: '담당',
    reviewOn: '2099-01-01',
    ...patch,
  });
  expect(gateProblems([row({})], '2026-12-02')).toBe(0);
  expect(gateProblems([row({ owner: ' ' })], '2026-12-02')).toBe(1);
  expect(gateProblems([row({ reviewOn: '2026-12-02' })], '2026-12-02')).toBe(1);
  expect(gateProblems([row({ result: '' })], '2026-12-02')).toBe(1);
  expect(canonical({ value: '열림', base_value: '닫힘', gates: null })).toBe(
    '{"base_value":"닫힘","gates":null,"value":"열림"}',
  );
  expect(canonical([{ result: '통과', gate: 'legal' }])).toBe('[{"gate":"legal","result":"통과"}]');
});
