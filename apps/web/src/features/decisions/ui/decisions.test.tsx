import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { AxiosAdapter } from 'axios';
import { createRoutesStub } from 'react-router';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { client } from '../../../shared/api/client';
import { createQueryClient } from '../../../shared/api/query-client';
import { DecisionDetailPage } from './decision-detail-page';
import { DecisionNewPage } from './decision-new-page';
import { DecisionsPage } from './decisions-page';

const originalAdapter = client.defaults.adapter;
let calls: Array<{ method: string; path: string; query: URLSearchParams; body: unknown }> = [];
let actions: string[] = [];
let approvedVersion: number | undefined;
let links: unknown[] = [];

const DECISION = {
  id: 'd1',
  kind: '결정',
  no: 'DEC-0001',
  title: '내보내기는 문서 보기에서만',
  version: 1,
  state: '초안',
  record_version_at: '2026-12-03T01:00:00Z',
  acc_id: 'a1',
  field_values: {
    'dec.date': '2026-12-03',
    'dec.owner': 'm1',
    'dec.status': '제안',
    'dec.context': '목록마다 단추가 달라 헷갈렸다',
    dcl_lines: [
      { line_id: 1, 'dcl.no': '1', 'dcl.text': '목록에는 단추를 두지 않는다' },
      { line_id: 2, 'dcl.no': '2', 'dcl.text': '문서 보기에만 둔다' },
    ],
  },
};

const adapter: AxiosAdapter = (config) => {
  const path = (config.url ?? '').split('?')[0];
  const query = new URL(config.url ?? '', 'http://localhost').searchParams;
  const body = typeof config.data === 'string' ? JSON.parse(config.data) : undefined;
  calls.push({ method: config.method ?? '', path, query, body });
  let data: unknown = { items: [], total: 0, page: 1, size: 50 };
  let status = 200;
  if (path === '/api/v1/me/permissions')
    data = { actions, project_archived: false, record_kind_actions: {} };
  else if (path === '/api/v1/projects/p1/members')
    data = {
      items: [{ id: 'a1', mem_id: 'm1', member_name: '김민기' }],
      total: 1,
      page: 1,
      size: 50,
    };
  else if (path === '/api/v1/projects/p1/decisions')
    data = {
      items: [
        {
          id: 'd1',
          no: 'DEC-0001',
          title: '내보내기는 문서 보기에서만',
          version: 2,
          approved_version: 2,
          state: '승인',
          field_values: { 'dec.date': '2026-12-03', 'dec.owner': 'm1', 'dec.status': '승인' },
          superseded: '일부 대체',
          replaces: [],
          replaced_by: [{ id: 'd2', no: 'DEC-0002', clause: '1' }],
          related_requirements: [{ id: 'r1', no: 'REQ-0001' }],
        },
      ],
      total: 1,
      page: 1,
      size: 50,
    };
  else if (path === '/api/v1/records/d1' && config.method === 'get')
    data = {
      ...DECISION,
      ...(approvedVersion ? { approved_version: approvedVersion, state: '승인' } : {}),
    };
  else if (path === '/api/v1/records/d2')
    data = { ...DECISION, id: 'd2', no: 'DEC-0002', title: '새 결정' };
  else if (path === '/api/v1/records/d1/trace-links')
    data = {
      items: query.get('direction') === 'in' ? links : [],
      total: 0,
      page: 1,
      size: 50,
    };
  else if (path === '/api/v1/projects/p1/records' && config.method === 'post') {
    data = { id: 'd9', version: 1 };
    status = 201;
  } else if (path === '/api/v1/records/d1' && config.method === 'put')
    data = { id: 'd1', version: 2 };
  else if (path === '/api/v1/projects/p1/change-requests' && config.method === 'post') {
    data = { id: 'c1' };
    status = 201;
  }
  return Promise.resolve({ data, status, statusText: '', headers: {}, config });
};

beforeEach(() => {
  calls = [];
  actions = ['P-VIEW-CONTENT', 'P-DECISION-WRITE', 'P-BASELINE-CHANGE', 'P-CHANGE-PROPOSE'];
  approvedVersion = undefined;
  links = [];
  client.defaults.adapter = adapter;
});
afterEach(() => {
  client.defaults.adapter = originalAdapter;
});

function show(path: string) {
  const Stub = createRoutesStub([
    { path: '/projects/p1/decisions', Component: () => <DecisionsPage projectId="p1" /> },
    { path: '/projects/p1/decisions/new', Component: () => <DecisionNewPage projectId="p1" /> },
    {
      path: '/projects/p1/decisions/:id',
      Component: () => <DecisionDetailPage projectId="p1" decisionId="d1" />,
    },
    { path: '/projects/p1/changes/:id', Component: () => <p>변경 요청 상세</p> },
    { path: '*', Component: () => <p>다른 화면</p> },
  ]);
  return render(
    <QueryClientProvider client={createQueryClient()}>
      <Stub initialEntries={[path]} />
    </QueryClientProvider>,
  );
}

const listCalls = () =>
  calls.filter((call) => call.path === '/api/v1/projects/p1/decisions' && call.method === 'get');

test('목록 — 기본은 지금 유효한 결정만 읽고, 상태 · 대체 표시 · 담당 이름 · 대체된 결정을 보인다', async () => {
  show('/projects/p1/decisions');
  const table = await screen.findByRole('table', { name: '결정 기록 표' });
  await within(table).findByText('DEC-0001');
  expect(within(table).getByText('승인')).toBeInTheDocument();
  expect(within(table).getByText('일부 대체')).toBeInTheDocument();
  expect(await within(table).findByText('김민기')).toBeInTheDocument();
  expect(within(table).getByRole('link', { name: 'DEC-0002 조항 1' })).toBeInTheDocument();
  expect(within(table).getByRole('link', { name: 'REQ-0001' })).toBeInTheDocument();
  expect(listCalls()[0].query.getAll('filter')).toEqual([
    'superseded:ne:전부 대체',
    'dec.status:in:제안,승인',
  ]);
  expect(listCalls()[0].query.get('size')).toBe('50');
  // 사람과 기계를 가르는 표지 · 내부 ID는 화면에 없다
  expect(document.body.textContent).not.toMatch(/판단 주체|에이전트|m1|d1/);

  fireEvent.click(screen.getByRole('checkbox', { name: /모두 보기/ }));
  await waitFor(() => expect(listCalls().at(-1)?.query.getAll('filter')).toEqual([]));
  expect(screen.getByRole('button', { name: '결정 기록 쓰기' })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: '문서로 보기' })).toHaveAttribute(
    'href',
    '/projects/p1/documents/decisions',
  );
  // 목록에는 내보내기 단추가 없다
  expect(screen.queryByRole('button', { name: /내보내기/ })).not.toBeInTheDocument();
});

test('목록 — 쓰기 권한이 없으면 쓰기 단추가 없다', async () => {
  actions = ['P-VIEW-CONTENT'];
  show('/projects/p1/decisions');
  await screen.findByRole('table', { name: '결정 기록 표' });
  await waitFor(() =>
    expect(calls.some((call) => call.path === '/api/v1/me/permissions')).toBe(true),
  );
  expect(screen.queryByRole('button', { name: '결정 기록 쓰기' })).not.toBeInTheDocument();
});

test('새 결정 — 빈 칸은 그 칸에 까닭을 보이고, 채우면 상태 없이 조항을 임시 열쇠로 보낸다', async () => {
  show('/projects/p1/decisions/new');
  fireEvent.click(await screen.findByRole('button', { name: '저장' }));
  expect(await screen.findByText('제목을 적어 주세요')).toBeInTheDocument();
  expect(screen.getByText('담당을 골라 주세요')).toBeInTheDocument();
  expect(screen.getByText('정한 내용을 조항으로 하나 이상 적어 주세요')).toBeInTheDocument();
  expect(calls.some((call) => call.method === 'post')).toBe(false);
  // 꼭 있어야 하는 칸에는 표시가 없고, 비워도 되는 칸에만 「선택」이 붙는다
  expect(screen.getByLabelText('제목')).toBeInTheDocument();
  expect(screen.getByLabelText(/검토한 대안/).closest('div')?.textContent).toContain('선택');

  fireEvent.change(screen.getByLabelText('제목'), { target: { value: '새 결정' } });
  await screen.findByRole('option', { name: '김민기' });
  fireEvent.change(screen.getByLabelText('담당'), { target: { value: 'm1' } });
  fireEvent.change(screen.getByLabelText('맥락'), { target: { value: '정해야 했던 까닭' } });
  fireEvent.change(screen.getByLabelText('조항 본문'), { target: { value: '첫 조항' } });
  fireEvent.click(screen.getByRole('button', { name: '조항 더하기' }));
  expect(screen.getByText('저장하면 매겨집니다')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: '저장' }));
  await waitFor(() => expect(calls.some((call) => call.method === 'post')).toBe(true));
  const sent = calls.find((call) => call.method === 'post')?.body as {
    kind: string;
    title: string;
    field_values: Record<string, unknown>;
  };
  expect(sent.kind).toBe('결정');
  expect(sent.title).toBe('새 결정');
  expect(sent.field_values['dec.owner']).toBe('m1');
  expect(sent.field_values['dec.status']).toBeUndefined();
  expect(sent.field_values['dec.date']).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  expect(sent.field_values.dcl_lines).toEqual([{ client_line_key: 'n1', 'dcl.text': '첫 조항' }]);
});

test('상세 — 제안이면 편집 · 반려 · 채택이 보이고, 대체된 조항에 대체한 결정이 붙는다', async () => {
  links = [{ id: 'l1', kind: '대체', from_id: 'd2', to_id: 'd1', to_ver: 1, to_clause: '1' }];
  show('/projects/p1/decisions/d1');
  expect(await screen.findByRole('heading', { name: 'DEC-0001 내보내기는 문서 보기에서만' }));
  expect(await screen.findByText('상태 제안 · 일부 대체')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: '편집' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: '채택' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: '초안 버리기' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /내보내기/ })).not.toBeInTheDocument();
  const clauses = screen.getByRole('table', { name: '결정 내용 항목' });
  expect(await within(clauses).findByRole('link', { name: 'DEC-0002 새 결정' })).toHaveAttribute(
    'href',
    '/projects/p1/decisions/d2',
  );
  expect(within(clauses).getByText('문서 보기에만 둔다')).toBeInTheDocument();
  // 현행본 보기 — 대체된 조항은 본문 대신 옮겨 간 곳만
  fireEvent.click(screen.getByRole('checkbox', { name: /현행본 보기/ }));
  expect(within(clauses).queryByText('목록에는 단추를 두지 않는다')).not.toBeInTheDocument();
  expect(within(clauses).getByText('문서 보기에만 둔다')).toBeInTheDocument();
  const relations = screen.getByRole('table', { name: '대체 관계' });
  expect(within(relations).getByText('이 결정을 대체함')).toBeInTheDocument();
  expect(within(relations).getByText('이 결정의 조항 1')).toBeInTheDocument();

  // 반려 — 한 번 묻고 상태 반려의 새 버전으로
  fireEvent.click(screen.getByRole('button', { name: '반려' }));
  const ask = screen.getByRole('group', { name: '반려 확인' });
  fireEvent.click(within(ask).getByRole('button', { name: '반려' }));
  await waitFor(() => expect(calls.some((call) => call.method === 'put')).toBe(true));
  const sent = calls.find((call) => call.method === 'put')?.body as {
    base_version: number;
    field_values: Record<string, unknown>;
  };
  expect(sent.base_version).toBe(1);
  expect(sent.field_values['dec.status']).toBe('반려');
  expect(sent.field_values.dcl_lines).toHaveLength(2);
});

test('상세 — 채택된 결정은 편집 대신 변경 요청으로 올리고, 바꾸는 이유를 묻는다', async () => {
  approvedVersion = 1;
  show('/projects/p1/decisions/d1');
  expect(await screen.findByText('상태 승인')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '편집' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '채택' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: '변경 요청으로 올리기' }));
  const form = await screen.findByRole('form', { name: 'DEC-0001 변경 요청으로 올리기' });
  fireEvent.change(within(form).getByLabelText('제목'), { target: { value: '바꾼 제목' } });
  fireEvent.click(within(form).getByRole('button', { name: '변경 요청으로 올리기' }));
  expect(await within(form).findByText('바꾸는 이유를 적어 주세요')).toBeInTheDocument();
  fireEvent.change(within(form).getByLabelText('바꾸는 이유'), {
    target: { value: '이름을 바로잡는다' },
  });
  fireEvent.click(within(form).getByRole('button', { name: '변경 요청으로 올리기' }));
  expect(await screen.findByText('변경 요청 상세')).toBeInTheDocument();
  const sent = calls.find((call) => call.path.endsWith('/change-requests'))?.body as {
    reason: string;
    targets: Array<{ target_id: string; seen_ver: number; changes: unknown[] }>;
  };
  expect(sent.reason).toBe('이름을 바로잡는다');
  expect(sent.targets[0]).toEqual({
    target_id: 'd1',
    seen_ver: 1,
    changes: [{ path: { field: 'title' }, new_value: '바꾼 제목' }],
  });
});

test('상세 — 쓰기 · 승인 권한이 없으면 읽기만 한다', async () => {
  actions = ['P-VIEW-CONTENT'];
  show('/projects/p1/decisions/d1');
  await screen.findByText('상태 제안');
  await waitFor(() =>
    expect(calls.some((call) => call.path === '/api/v1/me/permissions')).toBe(true),
  );
  for (const name of ['편집', '반려', '채택', '초안 버리기'])
    expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
  expect(screen.getByRole('link', { name: '문서 보기' })).toBeInTheDocument();
});
