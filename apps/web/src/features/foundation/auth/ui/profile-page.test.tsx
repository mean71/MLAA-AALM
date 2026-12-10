import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { AxiosError, AxiosHeaders, type AxiosAdapter } from 'axios';
import { createRoutesStub } from 'react-router';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { client } from '../../../../shared/api/client';
import { createQueryClient } from '../../../../shared/api/query-client';
import { ProfilePage } from './profile-page';

const original = client.defaults.adapter;
let memberName = '정하람';
let memberVersion = 3;
/** 다음 고치기를 이 상태로 거부(409 · 422) — 없으면 받아들인다 */
let rejectWith: { status: number; code: string; detail: string } | null = null;
let sent: unknown[] = [];
const adapter: AxiosAdapter = (config) => {
  const url = (config.url ?? '').split('?')[0];
  const ok = (data: unknown) =>
    Promise.resolve({ status: 200, statusText: 'OK', data, headers: {}, config });
  if (url === '/api/v1/me' && config.method === 'patch') {
    if (rejectWith) {
      return Promise.reject(
        new AxiosError('거부', 'ERR_BAD_REQUEST', config, null, {
          status: rejectWith.status,
          statusText: '',
          data: { code: rejectWith.code, detail: rejectWith.detail },
          headers: new AxiosHeaders(),
          config,
        }),
      );
    }
    const body = JSON.parse(String(config.data)) as { member_name: string; mem_ver: number };
    sent.push(body);
    memberName = body.member_name;
    memberVersion = body.mem_ver + 1;
    return ok({ mem_id: 'm1', member_name: memberName, mem_ver: memberVersion });
  }
  if (url === '/api/v1/me')
    return ok({
      id: 'a1',
      kind: '소유자',
      member_name: memberName,
      mem_id: 'm1',
      mem_ver: memberVersion,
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
  memberName = '정하람';
  memberVersion = 3;
  rejectWith = null;
  sent = [];
});
afterEach(() => {
  client.defaults.adapter = original;
});

test('프로필 면 — 이름 · 이메일 · 조직과 내 프로젝트를 보이고 이름만 고치는 단추가 있다', async () => {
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
  expect(screen.getByRole('button', { name: '이름 고치기' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '저장' })).toBeNull();
  expect(screen.getByRole('link', { name: '프로필' })).toHaveAttribute('aria-current', 'page');
  expect(screen.getByRole('link', { name: '보안 설정' })).toHaveAttribute(
    'href',
    '/me?tab=security',
  );
});

function renderProfile() {
  const Stub = createRoutesStub([{ path: '/me', Component: ProfilePage }]);
  render(
    <QueryClientProvider client={createQueryClient()}>
      <Stub initialEntries={['/me']} />
    </QueryClientProvider>,
  );
}

test('이름 고치기 — 저장하면 본 구성원 버전과 함께 보내고 고친 이름이 보인다', async () => {
  renderProfile();
  fireEvent.click(await screen.findByRole('button', { name: '이름 고치기' }));
  const field = screen.getByRole('textbox', { name: '표시 이름' });
  expect(field).toHaveValue('정하람');
  fireEvent.change(field, { target: { value: '  하람  ' } });
  fireEvent.click(screen.getByRole('button', { name: '저장' }));
  expect(await screen.findByText('표시 이름을 고쳤습니다')).toBeInTheDocument();
  expect(sent).toEqual([{ member_name: '하람', mem_ver: 3 }]);
  await waitFor(() => expect(screen.getByText('하람', { selector: 'span' })).toBeInTheDocument());
  expect(screen.queryByRole('textbox', { name: '표시 이름' })).toBeNull();
});

test('이름 고치기 — 비운 채 저장하면 보내지 않고 이유를 보이며, 취소하면 원래 이름이 남는다', async () => {
  renderProfile();
  fireEvent.click(await screen.findByRole('button', { name: '이름 고치기' }));
  fireEvent.change(screen.getByRole('textbox', { name: '표시 이름' }), { target: { value: '' } });
  fireEvent.click(screen.getByRole('button', { name: '저장' }));
  expect(await screen.findByText('표시 이름을 적어 주세요')).toBeInTheDocument();
  expect(sent).toEqual([]);
  fireEvent.click(screen.getByRole('button', { name: '취소' }));
  expect(screen.queryByRole('textbox', { name: '표시 이름' })).toBeNull();
  expect(screen.getByText('정하람', { selector: 'span' })).toBeInTheDocument();
});

test('이름 고치기 — 그 사이 다른 곳에서 고쳤으면(409) 적은 값은 남기고 새로 불러오게 한다', async () => {
  renderProfile();
  fireEvent.click(await screen.findByRole('button', { name: '이름 고치기' }));
  const field = screen.getByRole('textbox', { name: '표시 이름' });
  fireEvent.change(field, { target: { value: '새 이름' } });
  rejectWith = { status: 409, code: 'version_conflict', detail: '충돌' };
  fireEvent.click(screen.getByRole('button', { name: '저장' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('다른 곳에서 먼저 고쳤습니다');
  expect(screen.getByRole('textbox', { name: '표시 이름' })).toHaveValue('새 이름');
  expect(screen.getByRole('button', { name: '새로 불러오기' })).toBeInTheDocument();
});
