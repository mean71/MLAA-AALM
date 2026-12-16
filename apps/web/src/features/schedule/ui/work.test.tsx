import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { AxiosAdapter } from 'axios';
import { createRoutesStub } from 'react-router';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { client } from '../../../shared/api/client';
import { createQueryClient } from '../../../shared/api/query-client';
import { WorkDetailPage } from './work-detail-page';
import { WorkListPage } from './work-list-page';

const originalAdapter = client.defaults.adapter;
let calls: Array<{ method: string; path: string; query: URLSearchParams; body: unknown }> = [];
let actions: string[] = [];
let approvedVersion: number | undefined;
let trashedAt: string | undefined;
/** 책임 배정에서 정한 담당 — 연결된 업무 계정이 없는 구성원이면 서버가 담당으로 보이지 않는다 */
let assignedTo: string | null = null;
let linked = true;
/** 작업이 많은 프로젝트 — 있으면 작업 목록을 이것에서 쪽으로 잘라 준다(상태 거르기만 알아듣는다) */
let big: Array<Record<string, unknown>> | null = null;

/** 요약 셋 · 작업 패키지 240(요약마다 80) — 같은 요약 안은 앞 패키지를 기다리고, 2.1은 1.80을 기다린다 */
function bigProject(): Array<Record<string, unknown>> {
  const out: Array<Record<string, unknown>> = [];
  for (let s = 1; s <= 3; s += 1) {
    out.push({
      ...TOP,
      id: `s${s}`,
      no: `WBS-S${s}`,
      title: `요약 ${s}`,
      wbs_no: String(s),
      phase: '설계',
      field_values: { 'wbs.name': `요약 ${s}`, 'wbs.level': '요약' },
      overdue: false,
      children_done: 0,
      children_left: 80,
      actual_start: undefined,
    });
    for (let n = 1; n <= 80; n += 1) {
      const day = String(1 + ((n + s * 3) % 27)).padStart(2, '0');
      out.push({
        ...CHILD,
        id: `p${s}-${n}`,
        no: `WBS-${s}-${n}`,
        title: `패키지 ${s}-${n}`,
        wbs_no: `${s}.${n}`,
        phase: '설계',
        status: s === 1 && n === 5 ? '진행 중' : '다음 예정',
        field_values: {
          'wbs.name': `패키지 ${s}-${n}`,
          'wbs.level': '작업 패키지',
          'wbs.parent': `s${s}`,
          'wbs.start_plan': `2026-12-${day}`,
          'wbs.due': `2026-12-${day}`,
        },
        predecessors:
          n > 1
            ? [{ id: `p${s}-${n - 1}`, wbs_no: `${s}.${n - 1}`, kind: '실행 선행' }]
            : s === 2
              ? [{ id: 'p1-80', wbs_no: '1.80', kind: '실행 선행' }]
              : [],
      });
    }
  }
  return out;
}

const TOP = {
  id: 'w1',
  no: 'WBS-0001',
  title: '로그인',
  version: 1,
  state: '초안',
  status: '진행 중',
  wbs_no: '1',
  field_values: {
    'wbs.name': '로그인',
    'wbs.level': '요약',
    'wbs.order': 1,
    'wbs.done': '패스키로 들어간다',
    'wbs.due': '2026-12-10',
    'wbs.status': '진행 중',
  },
  assignee: { member_id: 'm1' },
  linked_requirements: [{ id: 'r1', no: 'REQ-0001' }],
  overdue: true,
  children_done: 1,
  children_left: 1,
  actual_start: '2026-12-01T03:00:00Z',
};
const CHILD = {
  id: 'w2',
  no: 'WBS-0002',
  title: '로그인 화면',
  version: 1,
  state: '초안',
  status: '다음 예정',
  wbs_no: '1.1',
  field_values: {
    'wbs.name': '로그인 화면',
    'wbs.level': '작업 패키지',
    'wbs.parent': 'w1',
    'wbs.order': 1,
    'wbs.done': '화면이 뜬다',
  },
  overdue: false,
  children_done: 0,
  children_left: 0,
};
/** 그림 보기에만 나오는 셋째 작업 — 기간이 있고, 「로그인 화면」이 끝나야 시작한다 */
const LATER = {
  ...CHILD,
  id: 'w3',
  no: 'WBS-0003',
  title: '로그인 시험',
  wbs_no: '1.2',
  field_values: {
    ...CHILD.field_values,
    'wbs.name': '로그인 시험',
    'wbs.order': 2,
    'wbs.start_plan': '2026-12-11',
    'wbs.due': '2026-12-15',
  },
  predecessors: [{ id: 'w2', wbs_no: '1.1' }],
  actual_start: '2026-12-11T03:00:00Z',
};
const page = (items: unknown[]) => ({ items, total: items.length, page: 1, size: 50 });

const adapter: AxiosAdapter = (config) => {
  const path = (config.url ?? '').split('?')[0];
  const query = new URL(config.url ?? '', 'http://localhost').searchParams;
  const body = typeof config.data === 'string' ? JSON.parse(config.data) : undefined;
  calls.push({ method: config.method ?? '', path, query, body });
  let data: unknown = page([]);
  let status = 200;
  if (path === '/api/v1/me/permissions')
    data = { actions, project_archived: false, record_kind_actions: {} };
  else if (path === '/api/v1/projects/p1/members')
    data = page([
      { id: 'a1', mem_id: 'm1', member_name: '한지우' },
      { id: 'a2', mem_id: 'm2', member_name: '박서연' },
    ]);
  else if (path === '/api/v1/projects/p1/work-items' && big) {
    const status = query
      .getAll('filter')
      .find((rule) => rule.startsWith('status:eq:'))
      ?.slice('status:eq:'.length);
    const rows = status ? big.filter((row) => row.status === status) : big;
    const size = Number(query.get('size') ?? 50);
    const at = (Number(query.get('page') ?? 1) - 1) * size;
    data = { items: rows.slice(at, at + size), total: rows.length, page: 1, size };
  } else if (path === '/api/v1/projects/p1/work-items') {
    const filter = query.getAll('filter');
    if (filter.includes('parent:eq:none')) data = page([TOP]);
    else if (filter.includes('parent:eq:w1')) data = page([CHILD]);
    else if (query.get('size') === '100' && !query.get('q')) data = page([TOP, CHILD, LATER]);
    else data = page([TOP, CHILD]);
  } else if (path === '/api/v1/projects/p1/next-work')
    data = page([{ id: 'w2', version: 1, name: '로그인 화면', moscow: '필수' }]);
  else if (path === '/api/v1/records/w1/dependencies')
    data = page([
      {
        id: 'dep1',
        kind: '실행 선행',
        after: { id: 'w1', no: 'WBS-0001' },
        before: { id: 'w2', no: 'WBS-0002' },
        before_done: false,
        after_name: '로그인',
        after_status: '진행 중',
        before_name: '로그인 화면',
      },
    ]);
  else if (path === '/api/v1/records/w1/work-status')
    data = { status: '진행 중', waiting: '로그인 화면', waiting_kind: '앞 작업' };
  else if (path === '/api/v1/records/w1/assignment')
    data = { direct_assignment: { id: 'as1', member_id: 'm1' } };
  else if (path === '/api/v1/records/w2/assignment') {
    if (config.method === 'put') assignedTo = (body as { member_id: string | null }).member_id;
    data = assignedTo
      ? {
          direct_assignment: { id: 'as2', member_id: assignedTo },
          ...(linked ? { shown_assignee: { member_id: assignedTo, inherited: false } } : {}),
        }
      : {};
  } else if (path === '/api/v1/records/w1' && config.method === 'get')
    data = {
      ...TOP,
      kind: 'WBS 요소',
      acc_id: 'a1',
      record_version_at: '2026-12-03T01:00:00Z',
      ...(approvedVersion ? { approved_version: approvedVersion, state: '승인' } : {}),
      ...(trashedAt ? { trashed_at: trashedAt } : {}),
    };
  else if (path === '/api/v1/records/w1' && config.method === 'put')
    data = { id: 'w1', version: 2 };
  else if (path === '/api/v1/projects/p1/records' && config.method === 'post') {
    data = { id: 'w9', version: 1 };
    status = 201;
  } else if (path === '/api/v1/projects/p1/records' && config.method === 'get')
    data = page([
      {
        ...CHILD,
        kind: 'WBS 요소',
        trashed_at: '2026-12-09T02:00:00Z',
        trashed_by_id: 'a1',
      },
    ]);
  else if (path === '/api/v1/projects/p1/change-requests' && config.method === 'post') {
    data = { id: 'cr1' };
    status = 201;
  } else if (path === '/api/v1/projects/p1/change-requests')
    data = page(approvedVersion ? [{ id: 'cr0', status: '열림' }] : []);
  return Promise.resolve({ data, status, statusText: '', headers: {}, config });
};

beforeEach(() => {
  calls = [];
  actions = ['P-VIEW-CONTENT', 'P-TASK', 'P-ASSIGN'];
  approvedVersion = undefined;
  trashedAt = undefined;
  assignedTo = null;
  linked = true;
  big = null;
  client.defaults.adapter = adapter;
});
afterEach(() => {
  client.defaults.adapter = originalAdapter;
});

function show(path: string) {
  const Stub = createRoutesStub([
    { path: '/projects/p1/work', Component: () => <WorkListPage projectId="p1" /> },
    {
      path: '/projects/p1/work/:id',
      Component: () => <WorkDetailPage projectId="p1" workId="w1" />,
    },
    { path: '*', Component: () => <p>다른 화면</p> },
  ]);
  return render(
    <QueryClientProvider client={createQueryClient()}>
      <Stub initialEntries={[path]} />
    </QueryClientProvider>,
  );
}

const listCalls = () =>
  calls.filter((call) => call.path === '/api/v1/projects/p1/work-items' && call.method === 'get');

test('목록 — 맨 위 작업만 한 쪽 읽고, 담당은 구성원 이름으로, 셈한 값과 다음 작업을 보인다', async () => {
  show('/projects/p1/work?view=table');
  const table = await screen.findByRole('table', { name: '작업 표' });
  await within(table).findByRole('link', { name: '로그인' });
  // 표의 읽기 — 다음 할 일 띠는 따로 모든 작업을 100건씩 읽는다
  const tableCall = listCalls().find((call) => call.query.get('size') === '50');
  expect(tableCall?.query.getAll('filter')).toEqual(['parent:eq:none']);
  expect(await within(table).findByText('한지우')).toBeInTheDocument();
  expect(within(table).getByText('마감 지남')).toBeInTheDocument();
  expect(within(table).getByText('REQ-0001')).toBeInTheDocument();
  expect(within(table).getByText('끝남 1 · 남음 1')).toBeInTheDocument();
  // 하위 작업은 누르기 전에는 읽지 않는다
  expect(within(table).queryByRole('link', { name: '로그인 화면' })).not.toBeInTheDocument();
  expect(listCalls().some((call) => call.query.getAll('filter').includes('parent:eq:w1'))).toBe(
    false,
  );
  const next = screen.getByRole('complementary', { name: '다음 작업' });
  expect(await within(next).findByRole('link', { name: '로그인 화면' })).toBeInTheDocument();
  expect(within(next).getByText(/연결된 요구의 중요도 순으로 셈합니다/)).toBeInTheDocument();
  // 만든 주체 · 기계 표지 · 내부 ID · 내보내기 단추는 화면에 없다
  expect(document.body.textContent).not.toMatch(/만든 주체|에이전트|AI|\bm1\b|\bw1\b/);
  expect(screen.queryByRole('button', { name: /내보내기/ })).not.toBeInTheDocument();
  expect(screen.getByRole('link', { name: '문서로 보기' })).toHaveAttribute(
    'href',
    '/projects/p1/documents/wbs',
  );
});

test('목록 — 누른 줄의 하위 작업만 그때 읽어 같은 표에 들여 잇는다', async () => {
  show('/projects/p1/work?view=table');
  const table = await screen.findByRole('table', { name: '작업 표' });
  fireEvent.click(await within(table).findByRole('button', { name: '하위 작업 펼치기' }));
  // 표 안의 표를 만들지 않는다 — 하위 작업은 같은 표의 줄이다
  expect(await within(table).findByRole('link', { name: '로그인 화면' })).toBeInTheDocument();
  expect(screen.getAllByRole('table')).toHaveLength(1);
  const child = listCalls().filter((call) => call.query.getAll('filter').includes('parent:eq:w1'));
  expect(child).toHaveLength(1);
  expect(child[0].query.get('size')).toBe('100');
});

test('목록 — 조건을 걸면 계층을 접지 않고 맞는 작업을 서버에서 걸러 읽는다', async () => {
  show('/projects/p1/work?view=table');
  await screen.findByRole('table', { name: '작업 표' });
  // 거르기는 도구 줄 한 줄에 바로 있다
  fireEvent.click(screen.getByRole('checkbox', { name: '마감 지난 것만' }));
  await waitFor(() =>
    expect(listCalls().at(-1)?.query.getAll('filter')).toEqual(['overdue:eq:true']),
  );
  expect(listCalls().at(-1)?.query.get('page')).toBe('1');
});

test('목록 — 쓰기 권한이 없으면 작업 더하기가 없다', async () => {
  actions = ['P-VIEW-CONTENT'];
  show('/projects/p1/work?view=table');
  await screen.findByRole('table', { name: '작업 표' });
  await waitFor(() =>
    expect(calls.some((call) => call.path === '/api/v1/me/permissions')).toBe(true),
  );
  expect(screen.queryByRole('button', { name: '작업 더하기' })).not.toBeInTheDocument();
});

test('새 작업 — 빈 칸은 그 칸에 까닭을 보이고, 채우면 적은 칸만 보낸다', async () => {
  show('/projects/p1/work');
  fireEvent.click(await screen.findByRole('button', { name: '작업 더하기' }));
  const card = screen.getByRole('region', { name: '새 작업' });
  fireEvent.click(within(card).getByRole('button', { name: '저장' }));
  expect(await within(card).findByText('작업 이름을 적어 주세요')).toBeInTheDocument();
  expect(within(card).getByText(/^완료 기준을 적어 주세요/)).toBeInTheDocument();
  fireEvent.change(within(card).getByLabelText('작업 이름'), { target: { value: '가입 화면' } });
  fireEvent.change(within(card).getByLabelText('완료 기준'), { target: { value: '가입이 된다' } });
  fireEvent.change(within(card).getByLabelText(/^마감/), { target: { value: '2026-12-12' } });
  fireEvent.click(within(card).getByRole('button', { name: '저장' }));
  expect(await screen.findByText('작업을 만들었습니다')).toBeInTheDocument();
  const post = calls.find((call) => call.method === 'post');
  expect(post?.body).toEqual({
    kind: 'WBS 요소',
    title: '가입 화면',
    field_values: {
      'wbs.name': '가입 화면',
      'wbs.done': '가입이 된다',
      'wbs.level': '작업 패키지',
      'wbs.order': 1,
      'wbs.due': '2026-12-12',
    },
  });
});

test('상세 — 상태 · 기다리는 것 · 담당 이름과 셈한 값의 까닭을 보이고, 상태를 고르면 새 버전으로 보낸다', async () => {
  show('/projects/p1/work/w1');
  expect(await screen.findByRole('heading', { name: '1 로그인' })).toBeInTheDocument();
  expect(await screen.findByText('기다리는 것(앞 작업): 로그인 화면')).toBeInTheDocument();
  expect(await screen.findByText('담당: 한지우')).toBeInTheDocument();
  expect(screen.getByText(/아래 값은 저장하지 않고 셈합니다/)).toBeInTheDocument();
  expect(screen.getByText('마감이 지났는데 끝나지 않았습니다')).toBeInTheDocument();
  expect(document.body.textContent).not.toMatch(/만든 주체|에이전트|\bm1\b|\bas1\b/);
  fireEvent.change(screen.getByLabelText('상태 고르기'), { target: { value: '완료' } });
  expect(await screen.findByText('상태를 바꿨습니다')).toBeInTheDocument();
  const put = calls.find((call) => call.method === 'put');
  expect(put?.path).toBe('/api/v1/records/w1');
  expect(put?.body).toMatchObject({
    base_version: 1,
    field_values: { 'wbs.status': '완료', 'wbs.name': '로그인' },
  });
});

test('상세 — 승인된 작업은 편집 · 상태 고르기 · 선행 더하기가 없고 까닭을 보인다', async () => {
  approvedVersion = 1;
  show('/projects/p1/work/w1');
  expect(await screen.findByRole('heading', { name: '1 로그인' })).toBeInTheDocument();
  // 머리의 상태 풀이와 작업 묶음 칸의 잠금 글 — 두 곳에 까닭이 보인다
  expect(await screen.findAllByText(/승인된 작업은 바로 고치지 못합니다/)).toHaveLength(2);
  expect(screen.getByText('칸 바로 고치기 — 승인된 작업이라 변경 요청으로')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '편집' })).not.toBeInTheDocument();
  expect(screen.queryByLabelText('상태 고르기')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('tab', { name: '선후 작업' }));
  expect(await screen.findByRole('link', { name: 'WBS-0002 로그인 화면' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '선행 더하기' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '끊기' })).not.toBeInTheDocument();
});

test('상세 — [삭제]는 그 자리에서 한 번 확인받고 휴지통으로 옮긴 뒤 목록에서 결과를 알린다', async () => {
  show('/projects/p1/work/w1');
  expect(await screen.findByRole('heading', { name: '1 로그인' })).toBeInTheDocument();
  expect(
    await screen.findByText('삭제 — 할 수 있음(휴지통으로 · 복원할 수 있음)'),
  ).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: '삭제' }));
  // 딸린 하위 작업 · 뒤 작업에 생기는 일과 번호가 당겨지는 것을 확인 자리에서 알린다
  expect(await screen.findByText(/하위 작업 2건은 함께 옮겨지지 않습니다/)).toBeInTheDocument();
  expect(screen.getByText(/뒤 형제의 번호가 당겨지고/)).toBeInTheDocument();
  expect(screen.getByText(/「WBS-0001 로그인」을 휴지통으로 옮깁니다/)).toBeInTheDocument();
  expect(calls.some((call) => call.path.endsWith('/delete'))).toBe(false);
  fireEvent.click(await screen.findByRole('button', { name: '휴지통으로 옮기기' }));
  expect(await screen.findByText('휴지통으로 옮겼습니다')).toBeInTheDocument();
  expect(screen.getByRole('tablist', { name: '보기' })).toBeInTheDocument();
  const sent = calls.find((call) => call.path === '/api/v1/records/w1/delete');
  expect(sent?.method).toBe('post');
  expect(sent?.body).toEqual({ base_version: 1 });
});

test('상세 — 승인된 작업은 [변경 요청으로 올리기]로 바뀐 칸만 올리고 그 요청으로 간다', async () => {
  approvedVersion = 1;
  actions = ['P-VIEW-CONTENT', 'P-TASK', 'P-CHANGE-PROPOSE'];
  show('/projects/p1/work/w1');
  expect(await screen.findByRole('heading', { name: '1 로그인' })).toBeInTheDocument();
  expect(await screen.findByText('변경 요청 — 변경 요청으로 올릴 수 있음')).toBeInTheDocument();
  expect(screen.getByText('삭제 — 승인된 적이 있는 작업은 지우지 못함')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '삭제' })).not.toBeInTheDocument();
  // 열린 변경 요청이 있으면 머리에 그 사실과 가는 길
  expect(await screen.findByRole('link', { name: '변경 요청 1 보기' })).toHaveAttribute(
    'href',
    '/projects/p1/changes/cr0',
  );
  // 머리와 작업 묶음 칸 — 두 곳에서 같은 카드를 연다
  expect(screen.getAllByRole('button', { name: '변경 요청으로 올리기' })).toHaveLength(2);
  fireEvent.click(screen.getAllByRole('button', { name: '변경 요청으로 올리기' })[0]!);
  const card = screen.getByRole('region', { name: '변경 요청으로 올리기' });
  fireEvent.change(within(card).getByLabelText(/^마감/), { target: { value: '2026-12-20' } });
  fireEvent.change(within(card).getByLabelText('고른 상태'), { target: { value: '완료' } });
  // 바꾸는 이유가 없으면 그 칸에서 막는다
  fireEvent.click(within(card).getByRole('button', { name: '변경 요청 올리기' }));
  expect(await within(card).findByText('바꾸는 이유를 적어 주세요')).toBeInTheDocument();
  expect(calls.some((call) => call.method === 'post')).toBe(false);
  fireEvent.change(within(card).getByLabelText('바꾸는 이유'), {
    target: { value: '앞 작업이 늦어졌다' },
  });
  fireEvent.click(within(card).getByRole('button', { name: '변경 요청 올리기' }));
  expect(await screen.findByText('다른 화면')).toBeInTheDocument();
  const sent = calls.find(
    (call) => call.path === '/api/v1/projects/p1/change-requests' && call.method === 'post',
  );
  expect(sent?.body).toEqual({
    targets: [
      {
        target_id: 'w1',
        seen_ver: 1,
        changes: [
          { path: { field: 'wbs.due' }, new_value: '2026-12-20' },
          { path: { field: 'wbs.status' }, new_value: '완료' },
        ],
      },
    ],
    reason: '앞 작업이 늦어졌다',
  });
  // 승인본은 직접 고치지 않는다
  expect(calls.some((call) => call.method === 'put')).toBe(false);
});

test('상세 — 승인 권한이 있으면 초안 작업에 [승인]이 있고, 승인된 작업에는 없다', async () => {
  actions = ['P-VIEW-CONTENT', 'P-BASELINE-CHANGE'];
  const first = show('/projects/p1/work/w1');
  expect(await screen.findByRole('button', { name: '승인' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '편집' })).not.toBeInTheDocument();
  first.unmount();
  approvedVersion = 1;
  show('/projects/p1/work/w1');
  expect(await screen.findByRole('heading', { name: '1 로그인' })).toBeInTheDocument();
  await screen.findByText('변경 요청 — 올릴 수 없음');
  expect(screen.queryByRole('button', { name: '승인' })).not.toBeInTheDocument();
});

test('상세 — 휴지통에 있는 작업은 읽기만 되고 [복원]으로 되돌린다', async () => {
  trashedAt = '2026-12-09T02:00:00Z';
  show('/projects/p1/work/w1?trash=1');
  expect(await screen.findByText(/휴지통에 있는 작업입니다/)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '편집' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '삭제' })).not.toBeInTheDocument();
  expect(screen.queryByLabelText('상태 고르기')).not.toBeInTheDocument();
  expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual(['본문', '이력']);
  // 살아 있는 작업에만 있는 조회는 부르지 않는다
  expect(calls.some((call) => call.path.endsWith('/work-status'))).toBe(false);
  trashedAt = undefined;
  fireEvent.click(await screen.findByRole('button', { name: '복원' }));
  expect(await screen.findByText('복원했습니다')).toBeInTheDocument();
  const sent = calls.find((call) => call.path === '/api/v1/records/w1/restore');
  expect(sent?.body).toEqual({ base_version: 1 });
  expect(await screen.findByRole('button', { name: '편집' })).toBeInTheDocument();
});

test('목록 — 휴지통을 켜면 지운 작업만 쪽으로 읽고, 줄에서 복원하거나 상세로 간다', async () => {
  show('/projects/p1/work?trash=1&view=table');
  const trash = await screen.findByRole('table', { name: '휴지통의 작업' });
  expect(await within(trash).findByText('로그인 화면')).toBeInTheDocument();
  expect(screen.queryByRole('table', { name: '작업 표' })).not.toBeInTheDocument();
  const read = calls.find(
    (call) => call.path === '/api/v1/projects/p1/records' && call.method === 'get',
  );
  expect(read?.query.get('kind')).toBe('WBS 요소');
  expect(read?.query.get('trash')).toBe('true');
  expect(read?.query.get('size')).toBe('25');
  expect(within(trash).getByRole('link', { name: '상세 보기 — WBS-0002' })).toHaveAttribute(
    'href',
    '/projects/p1/work/w2?trash=1',
  );
  fireEvent.click(within(trash).getByRole('button', { name: '복원 — WBS-0002' }));
  expect(await screen.findByText('복원했습니다')).toBeInTheDocument();
  expect(calls.find((call) => call.path === '/api/v1/records/w2/restore')?.body).toEqual({
    base_version: 1,
  });
  // 휴지통을 끄면 작업 표로 돌아온다
  fireEvent.click(screen.getByRole('checkbox', { name: /^휴지통/ }));
  expect(await screen.findByRole('table', { name: '작업 표' })).toBeInTheDocument();
});

test('보기 — 보기 값 없이 열면 간트로 열리고, 계층을 접지 않은 작업을 100건씩 읽어 막대로 그린다', async () => {
  const view = show('/projects/p1/work');
  expect((await screen.findAllByRole('tab')).map((tab) => tab.textContent)).toEqual([
    '간트',
    '네트워크',
    '표',
    '책임 배정',
  ]);
  const names = await screen.findAllByRole('button', { name: /로그인 시험 · 시작 예정/ });
  expect(names[0]).toHaveAccessibleName(
    '1.2 로그인 시험 · 시작 예정 26. 12. 11. · 마감 26. 12. 15. · 실제 시작 26. 12. 11. · 담당 없음 · 다음 예정',
  );
  expect(screen.getByRole('tab', { name: '간트' })).toHaveAttribute('aria-selected', 'true');
  const read = listCalls().find((call) => call.query.get('size') === '100');
  expect(read?.query.getAll('filter')).toEqual([]);
  expect(read?.query.get('page')).toBe('1');
  // 착수한 작업에는 실제 시작부터 오늘까지의 진한 막대가 따로 놓인다
  expect(view.container.querySelectorAll('[data-progress]')).toHaveLength(1);
  // 기간이 빈 작업은 막대 대신 글로 — 그 작업에 닿는 의존 수도 함께(선을 그릴 막대가 없다)
  expect(screen.getByText('날짜 없음 · 의존 1')).toBeInTheDocument();
  // 묶음 머리를 접으면 하위 작업 줄이 빠진다
  fireEvent.click(screen.getByRole('button', { name: '1 로그인 묶음 접기' }));
  expect(screen.queryByRole('button', { name: /로그인 시험 · 시작 예정/ })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: '1 로그인 묶음 펼치기' }));
  // 줄을 고르면 옆에 고른 작업
  fireEvent.click(screen.getAllByRole('button', { name: /^1 로그인 · 시작 예정/ })[0]);
  expect(await screen.findByRole('complementary', { name: '고른 작업' })).toBeInTheDocument();
  // 같은 내용을 표로 읽는 길
  fireEvent.click(screen.getByRole('button', { name: '보기 「표」' }));
  expect(await screen.findByRole('table', { name: '작업 표' })).toBeInTheDocument();
  // 보기를 바꿔도 고른 작업은 남는다
  expect(screen.getByRole('complementary', { name: '고른 작업' })).toBeInTheDocument();
});

test('[0012 14-22] 다음 할 일 — 끝나지 않은 첫 차례와 까닭의 수, 펼치면 차례 일곱의 완료 · 미완과 완료 기준', async () => {
  show('/projects/p1/work');
  const band = await screen.findByRole('region', { name: '다음 할 일' });
  // 맨 위 작업 「로그인」에 단계가 없다 — 첫 차례 단계 정하기가 끝나지 않음
  expect(await within(band).findByText('단계 정하기')).toBeInTheDocument();
  expect(within(band).getByText('단계가 빈 맨 위 작업 1')).toBeInTheDocument();
  // 작업 나누기(작업 3) · 앞뒤 잇기(요약 줄 빼고 모두 이어짐)만 끝남
  expect(within(band).getByText(/2 \/ 7 차례 완료/)).toBeInTheDocument();
  fireEvent.click(within(band).getByRole('button', { name: '차례 펼치기' }));
  const steps = within(band).getAllByRole('listitem');
  expect(steps).toHaveLength(7);
  expect(steps[3]).toHaveTextContent('미완담당 정하기담당 없는 작업 패키지 2');
  // 차례의 [가기]는 그 차례를 하는 보기로 — 담당 정하기는 책임 배정
  fireEvent.click(within(steps[3]).getByRole('button', { name: '가기 ›' }));
  expect(await screen.findByRole('tab', { name: '책임 배정' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
});

test('[0046 6-11 · 6-12 · 6-13] 간트 — 도구는 찾기 줄 한 줄에, 옆 상자 없이 본문 폭 전부, 손대지 않은 막대는 점선', async () => {
  const view = show('/projects/p1/work');
  await screen.findAllByRole('button', { name: /로그인 시험 · 시작 예정/ });
  const bar = screen.getByRole('search', { name: '작업 찾기' });
  // 보기 탭은 도구줄 첫 칸의 작은 탭 — 따로 탭 줄이 없다. 내 담당 · 임계 경로는 켜고 끄는 단추
  expect(within(bar).getByRole('tablist', { name: '보기' })).toBeInTheDocument();
  for (const name of ['임계 경로', '내 담당'])
    expect(within(bar).getByRole('button', { name, pressed: false })).toBeInTheDocument();
  for (const name of ['축소', '확대', '오늘로'])
    expect(within(bar).getByRole('button', { name })).toBeInTheDocument();
  expect(within(bar).getByText('범례')).toBeInTheDocument();
  // 상태 · 계층 · 개요 수준 · 기간 창은 [거르기]를 펼친 곳 — 막대 색은 범례를 펼친 곳
  expect(within(bar).getByText('거르기').closest('details')).toContainElement(
    within(bar).getByRole('group', { name: '개요 수준' }),
  );
  expect(within(bar).getByText('범례').closest('details')).toContainElement(
    within(bar).getByRole('group', { name: '막대 색' }),
  );
  // 그림 보기에는 다음 작업 상자가 없다
  expect(screen.queryByRole('complementary', { name: '다음 작업' })).not.toBeInTheDocument();
  // 담당이 정해진 줄에는 머리글자 동그라미, 아직 손대지 않은 작업의 막대는 점선
  expect(view.container.querySelectorAll('[data-bar="wait"]').length).toBeGreaterThan(0);
});

test('보기 — 주소의 view=net으로 열면 네트워크가 작업을 상자로, 앞 작업을 화살표로 그린다', async () => {
  show('/projects/p1/work?view=net');
  const figure = await screen.findByRole('group', { name: '작업 네트워크 — 상자 3 · 선 1' });
  expect(within(figure).getByRole('button', { name: /1\.2 로그인 시험/ })).toBeInTheDocument();
  expect(screen.getByRole('tab', { name: '네트워크' })).toHaveAttribute('aria-selected', 'true');
  expect(screen.queryByRole('table', { name: '작업 표' })).not.toBeInTheDocument();
  fireEvent.click(within(figure).getByRole('button', { name: /^1 로그인 —/ }));
  expect(await screen.findByRole('complementary', { name: '고른 작업' })).toBeInTheDocument();
});

test('[0046 6-6] 그림 — 작업이 200을 넘어도 쪽으로 나누지 않고 끝까지 읽어, 개요 수준 「요약 작업」으로 연다', async () => {
  big = bigProject();
  show('/projects/p1/work');
  await waitFor(() => expect(screen.getByRole('radio', { name: '요약 작업' })).toBeChecked());
  // 쪽 1 · 2 · 3을 100건씩 읽어 합친다
  await screen.findByRole('button', { name: '1 요약 1 묶음 펼치기' });
  const pages = listCalls()
    .filter((call) => call.query.get('size') === '100')
    .map((call) => call.query.get('page'));
  expect([...new Set(pages)].sort()).toEqual(['1', '2', '3']);
  // 장 넘김 · 내부 사정 글은 없다
  expect(screen.queryByRole('button', { name: '다음 장' })).not.toBeInTheDocument();
  for (const text of [/그리지 않았습니다/, /한 장에/, /이 장에서/, /\d+장 —/])
    expect(screen.queryByText(text)).not.toBeInTheDocument();
  // 의존 238은 모두 어딘가에 보인다 — 요약 안끼리는 묶음 안, 1.80 → 2.1은 묶음 막대 사이 선
  expect(
    screen.getByText(/의존 238 — 선 1 · 그 가운데 접힌 묶음으로 1 · 접힌 묶음 안 237/),
  ).toBeInTheDocument();
  expect(screen.getAllByText('안쪽 의존 79')).toHaveLength(3);
  // 개요 수준 「전체」 — 작업 줄이 펼쳐진다
  fireEvent.click(
    within(screen.getByRole('group', { name: '개요 수준' })).getByRole('radio', { name: '전체' }),
  );
  expect(
    (await screen.findAllByRole('button', { name: /^1\.1 패키지 1-1 · 시작 예정/ }))[0],
  ).toBeInTheDocument();
  expect(screen.getByText(/의존 238 — 선 238$|의존 238 — 선 238\./)).toBeInTheDocument();
});

test('[0046 6-7] 그림 — 거르기로 빠진 작업으로 가는 의존은 줄 끝 표지로 남고, 누르면 그 작업을 고른다', async () => {
  big = bigProject();
  show('/projects/p1/work');
  await screen.findByRole('button', { name: '1 요약 1 묶음 펼치기' });
  // 그림 보기의 상태 · 계층 · 개요 수준 · 기간 창은 도구줄 [거르기]를 펼친 곳에 [0046 6-11]
  fireEvent.click(screen.getByText('거르기'));
  fireEvent.change(screen.getByRole('combobox', { name: '상태' }), {
    target: { value: '진행 중' },
  });
  const edge = await screen.findByRole('button', {
    name: '앞 작업 1 · 뒤 작업 1 — 보이지 않는 작업 보기',
  });
  fireEvent.click(edge);
  const region = screen.getByRole('region', { name: '지금 줄에 없는 앞 · 뒤 작업' });
  fireEvent.click(within(region).getByRole('button', { name: '1.4 패키지 1-4' }));
  expect(await screen.findByRole('complementary', { name: '고른 작업' })).toBeInTheDocument();
  // 임계 경로는 거르기와 상관없이 모든 작업으로 셈한다
  fireEvent.click(screen.getByRole('button', { name: '임계 경로' }));
  expect(screen.getByText(/가장 긴 줄기 — 작업 \d+건/)).toBeInTheDocument();
});

test('책임 배정 — 작업 × 구성원 행렬에서 칸을 눌러 담당을 정하고, 담당인 칸은 한 번 확인한 뒤 해제한다', async () => {
  show('/projects/p1/work?view=raci');
  const matrix = await screen.findByRole('table', { name: '작업 책임 행렬' });
  expect(
    await within(matrix).findByRole('columnheader', { name: '한지우 · 1' }),
  ).toBeInTheDocument();
  expect(screen.getByText(/담당 없음 — 이 쪽 2건 가운데/)).toHaveTextContent('1 담당 없음');
  // 한 쪽 50줄 — 계층을 접지 않고 읽는다
  const read = listCalls().find((call) => call.query.get('size') === '50');
  expect(read?.query.getAll('filter')).toEqual([]);
  // 담당 없는 작업의 칸을 누르면 그 구성원이 담당이 된다
  fireEvent.click(
    within(matrix).getByRole('button', { name: '1.1 로그인 화면 — 박서연: 담당 아님' }),
  );
  expect(await screen.findByText('담당을 정했습니다')).toBeInTheDocument();
  const put = calls.find(
    (call) => call.path === '/api/v1/records/w2/assignment' && call.method === 'put',
  );
  expect(put?.body).toEqual({ member_id: 'm2', current_assignment_id: null });
  // 담당인 칸은 바로 해제하지 않고 한 번 묻는다
  fireEvent.click(within(matrix).getByRole('button', { name: '1 로그인 — 한지우: 담당' }));
  const ask = screen.getByRole('alertdialog', { name: '담당 해제 확인' });
  expect(
    calls.some((call) => call.path === '/api/v1/records/w1/assignment' && call.method === 'put'),
  ).toBe(false);
  fireEvent.click(within(ask).getByRole('button', { name: '해제' }));
  expect(await screen.findByText('담당을 해제했습니다')).toBeInTheDocument();
  expect(
    calls.find((call) => call.path === '/api/v1/records/w1/assignment' && call.method === 'put')
      ?.body,
  ).toEqual({ member_id: null, current_assignment_id: 'as1' });
});

test('책임 배정 — 담당을 정할 권한이 없으면 칸이 눌리지 않고 읽기만 한다', async () => {
  actions = ['P-VIEW-CONTENT'];
  show('/projects/p1/work?view=raci');
  const matrix = await screen.findByRole('table', { name: '작업 책임 행렬' });
  expect(await within(matrix).findByLabelText('1 로그인 — 한지우: 담당')).toHaveTextContent('R');
  expect(within(matrix).queryByRole('button', { name: /담당 아님/ })).not.toBeInTheDocument();
  expect(screen.getByText(/담당을 정할 권한이 없어 읽기만 합니다/)).toBeInTheDocument();
});

test('책임 배정 — 정한 구성원에게 연결된 업무 계정이 없어 담당으로 보이지 않으면 그 까닭을 알린다', async () => {
  linked = false;
  show('/projects/p1/work?view=raci');
  const matrix = await screen.findByRole('table', { name: '작업 책임 행렬' });
  fireEvent.click(
    await within(matrix).findByRole('button', { name: '1.1 로그인 화면 — 박서연: 담당 아님' }),
  );
  expect(
    await screen.findByText(/박서연 님을 담당으로 적었지만 연결된 업무 계정이 없어/),
  ).toBeInTheDocument();
  expect(screen.queryByText('담당을 정했습니다')).not.toBeInTheDocument();
});
