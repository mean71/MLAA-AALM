import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import type { AxiosAdapter } from 'axios';
import { createRoutesStub } from 'react-router';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { client } from '../../../shared/api/client';
import { createQueryClient } from '../../../shared/api/query-client';
import { LineHistory } from './line-history';

const original = client.defaults.adapter;
let seen: URL[] = [];
const adapter: AxiosAdapter = async (config) => {
  seen.push(new URL(config.url ?? '', 'http://localhost'));
  return { status: 200, statusText: '', headers: {}, config, data: { items: [], total: 0 } };
};
beforeEach(() => {
  seen = [];
  client.defaults.adapter = adapter;
});
afterEach(() => {
  client.defaults.adapter = original;
});

test('고른 줄의 기록으로 이력을 읽고, 제목에 초점을 두고, 닫기를 알린다', async () => {
  const onClose = vi.fn();
  const Stub = createRoutesStub([
    {
      path: '/',
      Component: () => (
        <LineHistory
          projectId="p1"
          canWrite={false}
          kind="column"
          recordId="c1"
          name="메일"
          columns={[]}
          onClose={onClose}
        />
      ),
    },
  ]);
  render(
    <QueryClientProvider client={createQueryClient()}>
      <Stub initialEntries={['/?history=versions']} />
    </QueryClientProvider>,
  );
  expect(await screen.findByRole('heading', { name: '컬럼 메일 이력' })).toHaveFocus();
  await vi.waitFor(() =>
    expect(seen.map((url) => url.pathname)).toContain('/api/v1/records/c1/versions'),
  );
  fireEvent.click(screen.getByRole('button', { name: '이력 닫기' }));
  expect(onClose).toHaveBeenCalledTimes(1);
});
