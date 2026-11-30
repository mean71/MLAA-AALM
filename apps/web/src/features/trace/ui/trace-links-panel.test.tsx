import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import { AxiosError, AxiosHeaders, type AxiosAdapter } from 'axios';
import { createRoutesStub } from 'react-router';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { client } from '../../../shared/api/client';
import type {
  GetRecordsRecordIdTraceLinksResponse,
  RecordView,
} from '../../../shared/api/generated/types.gen';
import { createQueryClient } from '../../../shared/api/query-client';
import { TraceLinksPanel } from './trace-links-panel';

const originalAdapter = client.defaults.adapter;
let calls: Array<{ method: string; path: string; from_id?: string }> = [];
let failure = 0;
let empty = false;
const adapter: AxiosAdapter = (config) => {
  const path = (config.url ?? '').split('?')[0];
  const query = new URL(config.url ?? '', 'http://localhost').searchParams;
  calls.push({ method: config.method ?? '', path, from_id: query.get('from_id') ?? undefined });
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
  if (path === '/api/v1/records/r1/trace-links')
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
            },
          ],
      total: empty ? 0 : 2,
      page: 1,
      size: 50,
    } satisfies GetRecordsRecordIdTraceLinksResponse;
  else
    data = {
      id: path.endsWith('r2') ? 'r2' : 'r3',
      no: path.endsWith('r2') ? 'REQ-0002' : 'TB-0001',
      title: path.endsWith('r2') ? '바뀐 요구' : '보관한 표',
      kind: path.endsWith('r2') ? '요구' : '테이블',
      version: path.endsWith('r2') ? 4 : 1,
      state: '승인',
      record_version_at: '2026-11-28T00:00:00Z',
      acc_id: 'a1',
    } satisfies RecordView;
  return Promise.resolve({ config, status: 200, statusText: '', headers: {}, data });
};
beforeEach(() => {
  calls = [];
  failure = 0;
  empty = false;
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

test('계약의 나가는 연결 조건으로 읽고 저장한 참조 버전과 지금 버전을 함께 보인다', async () => {
  renderPanel();
  const link = await screen.findByRole('link', { name: 'REQ-0002 바뀐 요구' });
  expect(link).toHaveAttribute('href', '/projects/p1/requirements/r2');
  const row = link.closest('tr')!;
  expect(within(row).getByText('3')).toBeInTheDocument();
  expect(within(row).getByText('지금 버전 4')).toBeInTheDocument();
  expect(within(row).getByText('낡은 버전 참조')).toBeInTheDocument();
  expect(await screen.findByText('보관된 기록 참조')).toBeInTheDocument();
  expect(calls.find((call) => call.path.endsWith('/trace-links'))).toMatchObject({ from_id: 'r1' });
  expect(calls.every((call) => call.method === 'get')).toBe(true);
});

test('연결이 없으면 빈 상태를 보인다', async () => {
  empty = true;
  renderPanel();
  expect(await screen.findByText('이어진 기록이 없습니다')).toBeInTheDocument();
});

test.each([403, 404])('연결 조회가 %i이면 없음 화면을 보인다', async (code) => {
  failure = code;
  renderPanel();
  expect(await screen.findByRole('heading', { name: '찾는 화면이 없습니다' })).toBeInTheDocument();
});
