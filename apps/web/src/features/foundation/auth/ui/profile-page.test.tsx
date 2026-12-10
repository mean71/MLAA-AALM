import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import { AxiosError, AxiosHeaders, type AxiosAdapter } from 'axios';
import { createRoutesStub } from 'react-router';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { client } from '../../../../shared/api/client';
import { createQueryClient } from '../../../../shared/api/query-client';
import { ProfilePage } from './profile-page';

const original = client.defaults.adapter;
const adapter: AxiosAdapter = (config) => {
  const url = (config.url ?? '').split('?')[0];
  const ok = (data: unknown) =>
    Promise.resolve({ status: 200, statusText: 'OK', data, headers: {}, config });
  if (url === '/api/v1/me')
    return ok({
      id: 'a1',
      kind: '소유자',
      member_name: '정하람',
      email: 'haram@example.test',
      org_id: 'o1',
      org_name: '하람 공방',
    });
  if (url === '/api/v1/projects')
    return ok({
      items: [
        { id: 'p1', name: '메뉴판 앱', archived: false },
        { id: 'p2', name: '재고 앱', archived: true },
      ],
      total: 2,
      page: 1,
      size: 50,
    });
  return Promise.reject(
    new AxiosError('실패', 'ERR_BAD_REQUEST', config, null, {
      status: 404,
      statusText: '',
      data: {},
      headers: new AxiosHeaders(),
      config,
    }),
  );
};
beforeEach(() => {
  client.defaults.adapter = adapter;
});
afterEach(() => {
  client.defaults.adapter = original;
});

test('프로필 면 — 이름 · 이메일 · 조직과 내 프로젝트를 읽기만 한다(고치는 단추 없음)', async () => {
  const Stub = createRoutesStub([{ path: '/me', Component: ProfilePage }]);
  render(
    <QueryClientProvider client={createQueryClient()}>
      <Stub initialEntries={['/me']} />
    </QueryClientProvider>,
  );
  expect(await screen.findByText('haram@example.test')).toBeInTheDocument();
  expect(screen.getAllByText(/하람 공방/).length).toBeGreaterThan(0);
  const table = await screen.findByRole('table', { name: '내 프로젝트' });
  expect(within(table).getByRole('link', { name: '메뉴판 앱' })).toHaveAttribute(
    'href',
    '/projects/p1',
  );
  expect(within(table).getByText('보관됨')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /편집|저장/ })).toBeNull();
  expect(screen.getByRole('link', { name: '프로필' })).toHaveAttribute('aria-current', 'page');
  expect(screen.getByRole('link', { name: '보안 설정' })).toHaveAttribute(
    'href',
    '/me?tab=security',
  );
});
