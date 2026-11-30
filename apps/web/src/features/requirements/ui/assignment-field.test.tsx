import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { AxiosError, AxiosHeaders, type AxiosAdapter } from 'axios';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { client } from '../../../shared/api/client';
import { createQueryClient } from '../../../shared/api/query-client';
import { AssignmentField } from './assignment-field';

const originalAdapter = client.defaults.adapter;
let actions: string[] = [];
let view: Record<string, unknown> = {};
let conflict = false;
let sent: unknown[] = [];
let reads = 0;
const adapter: AxiosAdapter = (config) => {
  const path = (config.url ?? '').split('?')[0];
  const ok = (data: unknown) =>
    Promise.resolve({ config, status: 200, statusText: '', headers: {}, data });
  if (path === '/api/v1/me/permissions')
    return ok({ scope_kind: '프로젝트', project_id: 'p1', authz_version: 1, actions });
  if (path === '/api/v1/projects/p1/members')
    return ok({
      items: [
        { id: 'acc-1', mem_id: 'm1', member_name: '민기' },
        { id: 'acc-1', mem_id: 'm1', member_name: '민기' },
        { id: 'acc-2', mem_id: 'm2', member_name: '서연' },
      ],
      total: 3,
    });
  if (path === '/api/v1/records/r1/assignment' && config.method === 'get') {
    reads += 1;
    return ok(view);
  }
  if (path === '/api/v1/records/r1/assignment') {
    sent.push(JSON.parse(config.data as string));
    if (conflict)
      return Promise.reject(
        new AxiosError('충돌', 'ERR_BAD_REQUEST', config, null, {
          config,
          status: 409,
          statusText: '',
          headers: new AxiosHeaders(),
          data: { type: 'https://mlaa.dev/problems/version_conflict' },
        }),
      );
    return ok({});
  }
  return Promise.reject(new Error('예상하지 않은 호출 ' + path));
};
beforeEach(() => {
  actions = ['P-VIEW-CONTENT', 'P-ASSIGN'];
  view = {};
  conflict = false;
  sent = [];
  reads = 0;
  client.defaults.adapter = adapter;
});
afterEach(() => {
  client.defaults.adapter = originalAdapter;
});
const show = () =>
  render(
    <QueryClientProvider client={createQueryClient()}>
      <AssignmentField projectId="p1" recordId="r1" />
    </QueryClientProvider>,
  );

test('직접 담당이 없으면 기능 영역의 담당을 물려받음으로 보인다', async () => {
  view = { shown_assignee: { member_id: 'm2', source_record_id: 'area', inherited: true } };
  show();
  expect(await screen.findByText(/서연 · 기능 영역에서 물려받음/)).toBeInTheDocument();
});

test('직접 담당은 있는데 보이는 담당이 비면 재지정 필요를 보인다', async () => {
  view = { direct_assignment: { id: 'as1', target_id: 'r1', member_id: 'gone' } };
  show();
  expect(await screen.findByText(/재지정 필요/)).toBeInTheDocument();
});

test('담당을 정하면 고른 구성원과 내가 본 지금 담당 줄을 함께 보낸다', async () => {
  view = {
    direct_assignment: { id: 'as1', target_id: 'r1', member_id: 'm1' },
    shown_assignee: { member_id: 'm1', source_record_id: 'r1', inherited: false },
  };
  show();
  fireEvent.click(await screen.findByRole('button', { name: '담당 정하기' }));
  expect(screen.getAllByRole('option', { name: '민기' })).toHaveLength(1);
  fireEvent.change(screen.getByLabelText('담당 구성원'), { target: { value: 'm2' } });
  fireEvent.click(screen.getByRole('button', { name: '저장' }));
  expect(await screen.findByText('담당을 정했습니다')).toBeInTheDocument();
  expect(sent).toEqual([{ member_id: 'm2', current_assignment_id: 'as1' }]);
});

test('풀기는 구성원 없이 보내고, 409이면 다시 읽고 까닭을 알린다', async () => {
  view = { direct_assignment: { id: 'as1', target_id: 'r1', member_id: 'm1' } };
  conflict = true;
  show();
  fireEvent.click(await screen.findByRole('button', { name: '담당 정하기' }));
  fireEvent.change(screen.getByLabelText('담당 구성원'), { target: { value: '' } });
  fireEvent.click(screen.getByRole('button', { name: '저장' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('다른 사람이 먼저 담당을 바꿨습니다');
  expect(sent).toEqual([{ member_id: null, current_assignment_id: 'as1' }]);
  expect(reads).toBeGreaterThan(1);
});

test('담당을 정할 권한이 없으면 보기만 하고 까닭을 보인다', async () => {
  actions = ['P-VIEW-CONTENT', 'P-REQ'];
  show();
  expect(await screen.findByText('담당을 정할 권한이 없어 보기만 합니다')).toBeInTheDocument();
  expect(screen.getByText(/담당 없음/)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '담당 정하기' })).toBeNull();
});
