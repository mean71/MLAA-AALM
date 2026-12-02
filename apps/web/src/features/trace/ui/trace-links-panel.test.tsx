import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { AxiosError, AxiosHeaders, type AxiosAdapter } from 'axios';
import { createRoutesStub } from 'react-router';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { client } from '../../../shared/api/client';
import type {
  GetRecordsRecordIdTraceLinksResponse,
  RecordView,
} from '../../../shared/api/generated/types.gen';
import { createQueryClient } from '../../../shared/api/query-client';
import { TraceLinksPanel } from './trace-links-panel';

const originalAdapter = client.defaults.adapter;
let calls: Array<{ method: string; path: string; query: URLSearchParams; body: unknown }> = [];
let failure = 0;
let empty = false;
let approved = false;
let actions: string[] = ['P-VIEW-CONTENT', 'P-REQ'];
const RECORDS: Record<string, Partial<RecordView>> = {
  r1: { id: 'r1', no: 'REQ-0001', title: '이 요구', kind: '요구', version: 2 },
  r2: { id: 'r2', no: 'REQ-0002', title: '바뀐 요구', kind: '요구', version: 4 },
  r3: { id: 'r3', no: 'TB-0001', title: '보관한 표', kind: '테이블', version: 1 },
  r4: { id: 'r4', no: 'REQ-0004', title: '아래 요구', kind: '요구', version: 5 },
};
const adapter: AxiosAdapter = (config) => {
  const path = (config.url ?? '').split('?')[0];
  const query = new URL(config.url ?? '', 'http://localhost').searchParams;
  const body = typeof config.data === 'string' ? JSON.parse(config.data) : undefined;
  calls.push({ method: config.method ?? '', path, query, body });
  if (failure)
    return Promise.reject(
      new AxiosError('거부', 'ERR_BAD_REQUEST', config, null, {
        config,
        status: failure,
        statusText: '',
        headers: new AxiosHeaders(),
        data: { code: failure === 403 ? 'action_not_permitted' : 'not_visible' },
      }),
    );
  let data: unknown;
  let status = 200;
  if (path === '/api/v1/records/r1/trace-links' && query.get('direction') === 'out')
    data = {
      items: empty
        ? []
        : [
            {
              id: 'l1',
              from_id: 'r1',
              from_ver: 2,
              to_id: 'r2',
              to_ver: 3,
              kind: '관련',
              record_kind: '요구',
              stale: true,
              archref: false,
            },
            {
              id: 'l2',
              from_id: 'r1',
              from_ver: 2,
              to_id: 'r3',
              to_ver: 1,
              kind: '관련',
              record_kind: '테이블',
              stale: false,
              archref: true,
              from_field: 'req.group',
            },
          ],
      total: empty ? 0 : 2,
      page: 1,
      size: 50,
    } satisfies GetRecordsRecordIdTraceLinksResponse;
  else if (path === '/api/v1/records/r1/trace-links')
    data = {
      items: empty ? [] : [{ id: 'l3', from_id: 'r4', from_ver: 5, kind: '상위', to_id: 'r1' }],
      total: empty ? 0 : 1,
      page: 1,
      size: 50,
    } satisfies GetRecordsRecordIdTraceLinksResponse;
  else if (path === '/api/v1/projects/p1/requirements')
    data = {
      items: [RECORDS.r1, RECORDS.r2].map((row) => ({ ...row, state: '초안' })),
      total: 2,
      page: 1,
      size: 25,
    };
  else if (path === '/api/v1/me/permissions')
    data = {
      scope_kind: '프로젝트',
      project_id: 'p1',
      authz_version: 1,
      actions,
      record_kind_actions: { 요구: 'P-REQ', 테이블: 'P-DATA-DESIGN-WRITE' },
    };
  else if (path === '/api/v1/trace-links') {
    status = 201;
    data = { id: 'l9', version: 1 };
  } else if (path.endsWith('/end')) data = { id: 'l1', ended_at: '2026-12-01T00:00:00Z' };
  else {
    const id = path.split('/').at(-1)!;
    data = {
      state: '승인',
      record_version_at: '2026-11-28T00:00:00Z',
      acc_id: 'a1',
      ...RECORDS[id],
      ...(id === 'r1' && approved ? { approved_version: 1 } : {}),
    } satisfies Partial<RecordView>;
  }
  return Promise.resolve({ config, status, statusText: '', headers: {}, data });
};
beforeEach(() => {
  calls = [];
  failure = 0;
  empty = false;
  approved = false;
  actions = ['P-VIEW-CONTENT', 'P-REQ'];
  client.defaults.adapter = adapter;
});
afterEach(() => {
  client.defaults.adapter = originalAdapter;
});
function renderPanel() {
  const Stub = createRoutesStub([
    { path: '/', Component: () => <TraceLinksPanel projectId="p1" recordId="r1" /> },
  ]);
  render(
    <QueryClientProvider client={createQueryClient()}>
      <Stub />
    </QueryClientProvider>,
  );
}

test('나가는 링크와 들어오는 링크를 방향 조건으로 따로 읽고 참조 버전과 지금 버전을 보인다', async () => {
  renderPanel();
  const link = await screen.findByRole('link', { name: 'REQ-0002 바뀐 요구' });
  expect(link).toHaveAttribute('href', '/projects/p1/requirements/r2');
  const row = link.closest('tr')!;
  expect(within(row).getByText('3')).toBeInTheDocument();
  expect(within(row).getByText('지금 버전 4')).toBeInTheDocument();
  expect(within(row).getByText('낡은 버전 참조')).toBeInTheDocument();
  expect(await screen.findByText('삭제된 기록 참조')).toBeInTheDocument();
  // 칸에서 생긴 연결은 끊지 못한다
  expect(screen.getByText('칸에서 이어짐 — 그 칸을 고치면 끊깁니다')).toBeInTheDocument();
  const incoming = screen.getByRole('table', { name: '이 요구를 가리키는 기록 표' });
  expect(await within(incoming).findByRole('link', { name: 'REQ-0004 아래 요구' })).toBeVisible();
  expect(within(incoming).getByText('하위 요구')).toBeInTheDocument();
  const directions = calls
    .filter((call) => call.path.endsWith('/trace-links'))
    .map((call) => call.query.get('direction'));
  expect(new Set(directions)).toEqual(new Set(['out', 'in']));
});

test('요구를 골라 이으면 두 끝의 지금 버전을 함께 보낸다', async () => {
  renderPanel();
  const form = await screen.findByRole('form', { name: '잇기' });
  await within(form).findByRole('option', { name: 'REQ-0002 바뀐 요구' });
  expect(within(form).queryByRole('option', { name: 'REQ-0001 이 요구' })).toBeNull();
  fireEvent.change(within(form).getByLabelText('이을 요구'), { target: { value: 'r2' } });
  fireEvent.click(within(form).getByRole('button', { name: '잇기' }));
  expect(await screen.findByText('이었습니다')).toBeInTheDocument();
  expect(calls.find((call) => call.path === '/api/v1/trace-links')?.body).toEqual({
    from_id: 'r1',
    from_ver: 2,
    to_id: 'r2',
    to_ver: 4,
    kind: '관련',
  });
});

test('승인된 적이 있는 요구는 상위 요구를 잇지 못하고 까닭을 보인다', async () => {
  approved = true;
  renderPanel();
  const form = await screen.findByRole('form', { name: '잇기' });
  fireEvent.change(within(form).getByLabelText('관계'), { target: { value: '상위' } });
  expect(within(form).getByRole('button', { name: '잇기' })).toBeDisabled();
  expect(within(form).getByText(/변경 요청으로 올려 주세요/)).toBeInTheDocument();
});

test('끊기는 한 번 묻고 출발 기록의 본 버전을 보낸다', async () => {
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
  try {
    renderPanel();
    const end = await screen.findByRole('button', { name: '끊기 — 관련' });
    await waitFor(() => expect(end).toBeEnabled());
    fireEvent.click(end);
    expect(await screen.findByText('연결을 끊었습니다')).toBeInTheDocument();
    const sent = calls.find((call) => call.path === '/api/v1/trace-links/l1/end');
    expect(sent?.body).toEqual({ base_version: 2 });
  } finally {
    confirm.mockRestore();
  }
});

test('연결이 없으면 빈 상태를 보인다', async () => {
  empty = true;
  renderPanel();
  expect(await screen.findByText('이어진 기록이 없습니다')).toBeInTheDocument();
  expect(screen.getByText('이 요구를 가리키는 기록이 없습니다')).toBeInTheDocument();
});

test.each([403, 404])('연결 조회가 %i이면 없음 화면을 보인다', async (code) => {
  failure = code;
  renderPanel();
  expect(await screen.findByRole('heading', { name: '찾는 화면이 없습니다' })).toBeInTheDocument();
});

test('요구를 쓸 권한이 없으면 잇기 · 끊기가 없다 — 읽기만', async () => {
  actions = ['P-VIEW-CONTENT'];
  renderPanel();
  expect(await screen.findByRole('link', { name: 'REQ-0002 바뀐 요구' })).toBeVisible();
  const incoming = screen.getByRole('table', { name: '이 요구를 가리키는 기록 표' });
  expect(await within(incoming).findByRole('link', { name: 'REQ-0004 아래 요구' })).toBeVisible();
  await waitFor(() =>
    expect(calls.some((call) => call.path === '/api/v1/me/permissions')).toBe(true),
  );
  expect(screen.queryByRole('form', { name: '잇기' })).toBeNull();
  expect(screen.queryByRole('button', { name: /^끊기/ })).toBeNull();
});
