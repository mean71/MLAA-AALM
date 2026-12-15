import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { AxiosAdapter } from 'axios';
import { createRoutesStub } from 'react-router';
import { afterEach, beforeEach, expect, test } from 'vitest';

import { client } from '../../../../shared/api/client';
import { createQueryClient } from '../../../../shared/api/query-client';
import { ThemeProvider } from '../../../../shared/theme/theme-provider';
import { ExternalPanel } from './external';

const PROJECT = '00000000-0000-4000-8000-000000000001';
const record = (id: string, no: string, title: string, field_values: object) => ({
  id,
  no,
  title,
  version: 1,
  state: '초안',
  field_values,
});
const RECORDS: Record<string, object[]> = {
  '외부 연계': [
    record('e1', 'EXT-0001', '메일 보내기', {
      'ext.partner': 'a1',
      'ext.dir': '보냄',
      'ext.method': 'API',
    }),
  ],
  '전문 항목': [
    record('f2', 'EXF-00002', '제목', { 'exf.ext': 'e1', 'exf.order': 2, 'exf.type': '문자' }),
    record('f1', 'EXF-00001', '받는 주소', {
      'exf.ext': 'e1',
      'exf.order': 1,
      'exf.type': '문자',
    }),
  ],
  '아키텍처 요소': [record('a1', 'AEL-0001', '메일 서비스', { 'ael.kind': '바깥 시스템' })],
};

const originalAdapter = client.defaults.adapter;
let actions: string[] = [];
let posted: { url: string; body: unknown }[] = [];
let read: string[] = [];
const adapter: AxiosAdapter = (config) => {
  const path = (config.url ?? '').split('?')[0];
  const params = (config.params ?? {}) as { kind?: string };
  const kind = params.kind ?? new URL(config.url ?? '', 'http://x').searchParams.get('kind') ?? '';
  let data: unknown = { items: [], total: 0, page: 1, size: 100 };
  if (config.method !== 'post') read.push(path);
  if (config.method === 'post') {
    posted.push({ url: path, body: JSON.parse(String(config.data)) });
    data = {};
  } else if (path.endsWith('/me/permissions')) data = { actions, record_kind_actions: {} };
  else if (path.endsWith('/records') && RECORDS[kind])
    data = { items: RECORDS[kind], total: RECORDS[kind].length, page: 1, size: 100 };
  return Promise.resolve({ data, status: 200, statusText: '', headers: {}, config });
};

beforeEach(() => {
  actions = ['P-VIEW-CONTENT', 'P-INTERFACE-WRITE'];
  posted = [];
  read = [];
  client.defaults.adapter = adapter;
});
afterEach(() => {
  client.defaults.adapter = originalAdapter;
});

function open(Component: () => React.ReactElement) {
  const Stub = createRoutesStub([{ path: '/', Component }]);
  render(
    <ThemeProvider>
      <QueryClientProvider client={createQueryClient()}>
        <Stub />
      </QueryClientProvider>
    </ThemeProvider>,
  );
}
const external = () => <ExternalPanel projectId={PROJECT} />;

test('외부 연계는 전문 항목을 차례대로 보이고 차례 바꾸기는 한 번에 저장한다', async () => {
  open(external);
  fireEvent.click(await screen.findByRole('button', { name: '메일 보내기' }));
  const panel = await screen.findByRole('region', { name: '전문 항목' });
  await waitFor(() => expect(within(panel).getAllByRole('listitem')).toHaveLength(2));
  expect(within(panel).getAllByRole('listitem')[0].textContent).toContain('받는 주소');
  fireEvent.click(within(panel).getByRole('button', { name: '제목 위로' }));
  await waitFor(() => expect(posted[0]?.url).toContain('/records:batch'));
  expect(posted[0].body).toMatchObject({
    mode: '전부 아니면 없음',
    items: [
      { record_id: 'f2', field_values: { 'exf.order': 1 } },
      { record_id: 'f1', field_values: { 'exf.order': 2 } },
    ],
  });
});

test('바깥 시스템 요소가 없으면 고를 목록에 다른 요소를 넣지 않고 먼저 적을 곳을 보인다', async () => {
  const keep = RECORDS['아키텍처 요소'];
  const keepExternals = RECORDS['외부 연계'];
  RECORDS['외부 연계'] = [];
  RECORDS['아키텍처 요소'] = [record('a2', 'AEL-0002', '웹 앱', { 'ael.kind': '컨테이너' })];
  try {
    open(external);
    const link = await screen.findByRole('link', { name: '아키텍처 뷰로 가기' });
    expect(link.getAttribute('href')).toBe(`/projects/${PROJECT}/architecture/views/context`);
    fireEvent.click(screen.getByRole('button', { name: '외부 연계 더하기' }));
    await screen.findByRole('complementary', { name: '외부 연계 더하기' });
    expect(screen.queryByRole('option', { name: /웹 앱/ })).toBeNull();
  } finally {
    RECORDS['아키텍처 요소'] = keep;
    RECORDS['외부 연계'] = keepExternals;
  }
});

test('펼친 연계는 탭 셋을 두고 추적 · 이력은 그 탭을 고를 때 그 연계 것만 읽는다', async () => {
  open(external);
  const row = await screen.findByRole('button', { name: '메일 보내기' });
  expect(screen.getByText('초안 · 버전 1')).toBeTruthy();
  fireEvent.click(row);
  await screen.findByRole('region', { name: '전문 항목' });
  const tabs = screen.getByRole('tablist', { name: 'EXT-0001의 탭' });
  expect(
    within(tabs)
      .getAllByRole('tab')
      .map((tab) => tab.textContent),
  ).toEqual(['전문 항목 2', '추적 링크', '이력']);
  const traced = () => read.filter((path) => path.includes('/interface/links'));
  const history = () => read.filter((path) => path.includes('/versions'));
  expect(traced()).toEqual([]);
  expect(history()).toEqual([]);
  fireEvent.click(within(tabs).getByRole('tab', { name: '추적 링크' }));
  await screen.findByRole('region', { name: '위쪽 표' });
  expect(new Set(traced())).toEqual(new Set(['/api/v1/records/e1/interface/links']));
  expect(history()).toEqual([]);
  fireEvent.click(within(tabs).getByRole('tab', { name: '이력' }));
  await waitFor(() => expect(history().length).toBeGreaterThan(0));
  expect(history().every((path) => path.startsWith('/api/v1/records/e1/'))).toBe(true);
});
