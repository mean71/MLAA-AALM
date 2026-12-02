import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { type AxiosAdapter } from 'axios';
import { createRoutesStub } from 'react-router';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { client } from '../../../shared/api/client';
import { createQueryClient } from '../../../shared/api/query-client';
import { RecheckTargetsPage } from './recheck-targets-page';

let seen: Array<{ call: string; query: Record<string, string>; body: Record<string, unknown> }> =
  [];
let actions: string[] = [];
const originalAdapter = client.defaults.adapter;

const OPEN_ROW = {
  id: 'rt-1',
  kind: '요구',
  cause_rec_id: 'r9',
  cause_ver: 3,
  cause_no: 'REQ-0009',
  cause_title: '원인 요구',
  target_id: 'r1',
  target_ver: 2,
  target_kind: '요구',
  target_no: 'REQ-0001',
  target_title: '영향받은 요구',
  via_kind: '근거',
};
const HELD_ROW = {
  ...OPEN_ROW,
  id: 'rt-2',
  target_id: 'r2',
  target_no: 'REQ-0002',
  target_title: '미뤄 둔 요구',
  close: '보류',
  by_id: 'a1',
  recheck_target_at: '2026-12-01T01:00:00Z',
};

const adapter: AxiosAdapter = (config) => {
  const url = new URL(config.url ?? '', 'http://localhost');
  const params = (config.params ?? {}) as Record<string, unknown>;
  const query: Record<string, string> = Object.fromEntries(url.searchParams);
  for (const [key, value] of Object.entries(params)) query[key] = String(value);
  const call = `${config.method?.toUpperCase()} ${url.pathname}`;
  seen.push({
    call,
    query,
    body: typeof config.data === 'string' && config.data ? JSON.parse(config.data) : {},
  });
  const ok = (data: unknown) =>
    Promise.resolve({ status: 200, statusText: '', data, headers: {}, config });
  switch (call) {
    case 'GET /api/v1/me/permissions':
      return ok({
        scope_kind: '프로젝트',
        authz_version: 1,
        actions,
        record_kind_actions: { 요구: 'P-REQ' },
      });
    case 'GET /api/v1/projects/p1/members':
      return ok({
        items: [{ id: 'a1', kind: '작업', member_name: '닫은 사람', role_id: 'role-1' }],
        total: 1,
        page: 1,
        size: 1,
      });
    case 'GET /api/v1/projects/p1/recheck-targets': {
      const items =
        query.include_closed === 'true'
          ? [OPEN_ROW, HELD_ROW]
          : query.close === '보류'
            ? [HELD_ROW]
            : query.close
              ? []
              : [OPEN_ROW];
      return ok({
        items,
        total: items.length,
        page: 1,
        size: 50,
        state_counts: [
          { state: '열림', count: 1 },
          { state: '갱신함', count: 0 },
          { state: '영향 없음', count: 0 },
          { state: '보류', count: 1 },
          { state: '취소', count: 0 },
        ],
      });
    }
    case 'POST /api/v1/recheck-targets/close':
      return ok({ id: 'rt-1' });
    default:
      return ok({});
  }
};

beforeEach(() => {
  seen = [];
  actions = ['P-VIEW-CONTENT', 'P-IMPACT-CLOSE', 'P-REQ'];
  client.defaults.adapter = adapter;
});

afterEach(() => {
  client.defaults.adapter = originalAdapter;
});

function open(search = '') {
  const Stub = createRoutesStub([
    { path: '/projects/p1/rechecks', Component: () => <RecheckTargetsPage projectId="p1" /> },
    { path: '/projects/p1/requirements/:id', Component: () => null },
  ]);
  render(
    <QueryClientProvider client={createQueryClient()}>
      <Stub initialEntries={['/projects/p1/rechecks' + search]} />
    </QueryClientProvider>,
  );
}

const lists = () => seen.filter((item) => item.call === 'GET /api/v1/projects/p1/recheck-targets');

test('목록 조회 하나로 두 기록의 이름 · 닫을 수 있는지 · 상태마다의 수를 그린다 — 줄마다 기록을 따로 읽지 않는다', async () => {
  open();

  const table = await screen.findByRole('table', { name: '재확인 대상 표' }, { timeout: 5000 });
  expect(
    await within(table).findByRole('link', { name: 'REQ-0009 원인 요구' }),
  ).toBeInTheDocument();
  expect(within(table).getByRole('link', { name: 'REQ-0001 영향받은 요구' })).toBeInTheDocument();
  await within(table).findByText('예');
  expect(screen.getByText('열림 1 · 갱신함 0 · 영향 없음 0 · 보류 1 · 취소 0')).toBeInTheDocument();
  expect(lists()).toHaveLength(1);
  expect(seen.some((item) => item.call.startsWith('GET /api/v1/records/'))).toBe(false);
  // 설계에 없는 「닫기」 열은 없다 — 줄이 여닫는 손잡이다
  expect(within(table).queryByRole('columnheader', { name: '닫기' })).toBeNull();
});

test('닫기 단추는 해결 유형을 고르기 전에도 켜져 있고, 누르면 걸린 칸을 알린다', async () => {
  open();
  const table = await screen.findByRole('table', { name: '재확인 대상 표' }, { timeout: 5000 });
  await within(table).findByText('예');
  fireEvent.click(within(table).getByRole('button', { name: '펼치기' }));
  const form = await screen.findByRole('form', { name: '재확인 닫기' });
  const close = within(form).getByRole('button', { name: '닫기' });
  expect(close).not.toBeDisabled();
  expect(close).not.toHaveAttribute('aria-disabled', 'true');

  fireEvent.click(close);
  expect(await within(form).findByText('해결 유형을 골라 주세요')).toBeInTheDocument();
  expect(seen.some((item) => item.call === 'POST /api/v1/recheck-targets/close')).toBe(false);

  fireEvent.click(within(form).getByRole('radio', { name: '보류' }));
  fireEvent.click(close);
  await waitFor(() =>
    expect(seen.find((item) => item.call === 'POST /api/v1/recheck-targets/close')?.body).toEqual({
      id: 'rt-1',
      close: '보류',
    }),
  );
  expect(await screen.findByText('닫았습니다 — 보류')).toBeInTheDocument();
});

test('쓰기 권한이 없으면 닫기 단추가 꺼지고 까닭을 보인다', async () => {
  actions = ['P-VIEW-CONTENT', 'P-IMPACT-CLOSE'];
  open();
  const table = await screen.findByRole('table', { name: '재확인 대상 표' }, { timeout: 5000 });
  await within(table).findByText('아니오 — 쓰기 권한 없음');
  fireEvent.click(within(table).getByRole('button', { name: '펼치기' }));
  const form = await screen.findByRole('form', { name: '재확인 닫기' });
  expect(within(form).getByRole('button', { name: '닫기' })).toBeDisabled();
  expect(
    within(form).getByText('닫을 수 없습니다 — 영향받은 기록의 쓰기 권한이 있어야 닫습니다'),
  ).toBeInTheDocument();
});

test('상태를 「전체」로 고르면 닫힌 것도 함께 묻고 닫은 쪽 열을 보인다', async () => {
  open();
  await screen.findByRole('table', { name: '재확인 대상 표' }, { timeout: 5000 });
  fireEvent.change(screen.getByLabelText('상태'), { target: { value: '전체' } });

  const table = screen.getByRole('table', { name: '재확인 대상 표' });
  expect(
    await within(table).findByRole('link', { name: 'REQ-0002 미뤄 둔 요구' }),
  ).toBeInTheDocument();
  const last = lists().at(-1);
  expect(last?.query.include_closed).toBe('true');
  expect(last?.query.close).toBeUndefined();
  expect(within(table).getByRole('columnheader', { name: '닫은 사람' })).toBeInTheDocument();
  expect(within(table).getByText('닫은 사람', { selector: 'td' })).toBeInTheDocument();
  // 닫힌 줄에는 여는 손잡이가 없다
  expect(within(table).getAllByRole('button', { name: '펼치기' })).toHaveLength(1);
});
