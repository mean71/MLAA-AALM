import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { AxiosAdapter } from 'axios';
import { createRoutesStub } from 'react-router';
import { afterEach, beforeEach, expect, test } from 'vitest';

import { client } from '../../../../shared/api/client';
import { createQueryClient } from '../../../../shared/api/query-client';
import { ThemeProvider } from '../../../../shared/theme/theme-provider';
import { riskOf, viewOf } from '../model/security';
import { SecurityDesignPage } from './security-page';

const PROJECT = '00000000-0000-4000-8000-000000000001';
const record = (id: string, no: string, title: string, field_values: object) => ({
  id,
  no,
  title,
  version: 1,
  field_values,
});
const THREAT = (id: string, no: string, title: string) =>
  record(id, no, title, {
    'thr.stride': '위장',
    'thr.scenario': title,
    'thr.likely': '상',
    'thr.impact': '상',
  });
const RECORDS: Record<string, object[]> = {
  위협: [THREAT('t1', 'TH-0001', '세션 탈취'), THREAT('t2', 'TH-0002', '자료 변조')],
  대응책: [record('c1', 'CT-0001', '세션 만료', { 'ctm.kind': '예방' })],
};

const originalAdapter = client.defaults.adapter;
let actions: string[] = [];
let posted: { url: string; body: unknown }[] = [];
const adapter: AxiosAdapter = (config) => {
  const path = (config.url ?? '').split('?')[0];
  const params = (config.params ?? {}) as { kind?: string };
  const kind = params.kind ?? new URL(config.url ?? '', 'http://x').searchParams.get('kind') ?? '';
  let data: unknown = { items: [], total: 0, page: 1, size: 100 };
  if (config.method === 'post') {
    posted.push({ url: path, body: JSON.parse(String(config.data)) });
    data = {};
  } else if (path.endsWith('/me/permissions')) data = { actions, record_kind_actions: {} };
  else if (path.endsWith('/records/c1/trace-links'))
    data = {
      items: [{ id: 'l1', kind: '대응', from_id: 'c1', to_id: 't1' }],
      total: 1,
      page: 1,
      size: 100,
    };
  else if (path.endsWith('/records') && RECORDS[kind])
    data = { items: RECORDS[kind], total: RECORDS[kind].length, page: 1, size: 100 };
  return Promise.resolve({ data, status: 200, statusText: '', headers: {}, config });
};

beforeEach(() => {
  actions = ['P-VIEW-CONTENT', 'P-ARCH-WRITE'];
  posted = [];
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
const security = () => <SecurityDesignPage projectId={PROJECT} />;

test('위험도는 가능성과 영향의 곱이고 모르는 보기는 위협으로 연다', () => {
  expect(riskOf('상', '상')).toBe('상');
  expect(riskOf('중', '하')).toBe('하');
  expect(riskOf('하', '상')).toBe('중');
  expect(riskOf('상', undefined)).toBeUndefined();
  expect(viewOf('없는 것')).toBe('threat');
});

test('대응책 없는 위협의 수를 세고 그것만 골라낸다', async () => {
  open(security);
  await screen.findByText(/대응책 없는\s+위협 1/);
  const table = await screen.findByRole('table', { name: '위협 표' });
  await waitFor(() => expect(within(table).getByText('CT-0001')).toBeTruthy());
  fireEvent.change(screen.getByLabelText('빠진 것만'), { target: { value: 'uncovered' } });
  expect(within(table).queryByRole('button', { name: '세션 탈취' })).toBeNull();
  expect(within(table).getByRole('button', { name: '자료 변조' })).toBeTruthy();
});

test('위험도 행렬의 칸을 누르면 위협 보기에 그 칸의 위협만 남는다', async () => {
  open(security);
  fireEvent.click(await screen.findByRole('tab', { name: '위험도 행렬' }));
  fireEvent.click(await screen.findByRole('button', { name: /가능성 상 영향 상 — 위협 2건/ }));
  await screen.findByRole('table', { name: '위협 표' });
  expect(screen.getByText(/행렬에서 고른 칸/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '칸 풀기' }));
  expect(screen.queryByText(/행렬에서 고른 칸/)).toBeNull();
});

test('위협 패널에서 대응책을 이으면 대응책에서 위협으로 보낸다', async () => {
  open(security);
  fireEvent.click(await screen.findByRole('button', { name: '자료 변조' }));
  const picker = await screen.findByLabelText('대응책 고르기');
  await waitFor(() => expect(within(picker).getByText('CT-0001 세션 만료')).toBeTruthy());
  fireEvent.change(picker, { target: { value: 'c1' } });
  fireEvent.click(screen.getByRole('button', { name: '대응책 잇기' }));
  await waitFor(() =>
    expect(posted[0]?.body).toEqual({ from_id: 'c1', to_id: 't2', to_ver: 1, kind: '대응' }),
  );
});

test('쓰기 권한이 없으면 만들기 · 편집 · 삭제 · 잇기 단추가 없다', async () => {
  actions = ['P-VIEW-CONTENT'];
  open(security);
  fireEvent.click(await screen.findByRole('button', { name: '자료 변조' }));
  await screen.findByText('이은 대응책 없음');
  for (const name of ['위협 더하기', '편집', '삭제', '대응책 잇기'])
    expect(screen.queryByRole('button', { name })).toBeNull();
});
