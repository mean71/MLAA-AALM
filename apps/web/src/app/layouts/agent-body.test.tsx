import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { AxiosError, AxiosHeaders, type AxiosAdapter } from 'axios';
import { createRoutesStub } from 'react-router';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { client } from '../../shared/api/client';
import { createQueryClient } from '../../shared/api/query-client';
import { ThemeProvider } from '../../shared/theme/theme-provider';
import { SessionBootstrap } from '../providers/session-bootstrap';
import { shouldOpenAtStart } from './agent-body';
import { PROJECT_NAV } from './nav';
import { ShellFrame } from './shell-frame';

const ME = {
  id: '019ac0de-0000-7000-8000-000000000001',
  kind: '소유자',
  member_name: '정하람',
  org_id: '019ac0de-0000-7000-8000-0000000000aa',
  org_name: '하람 공방',
} as const;

const original = client.defaults.adapter;
let actions: string[] = [];
let nextFails = false;
let nextCalls = 0;
let connections: unknown[] = [];
let connectionCalls = 0;

const NEXT = {
  items: [
    { id: 'w1', version: 1, name: '주문 목록 화면', moscow: '필수' },
    { id: 'w2', version: 1, name: '재고 알림', moscow: '권장' },
  ],
  total: 2,
  page: 1,
  size: 25,
};
const WAITING = {
  items: [
    { id: 'w3', no: 'W-3', version: 1, title: '결제 수단 연동', wbs_no: '1.3', field_values: {} },
  ],
  total: 1,
  page: 1,
  size: 25,
};
const CHANGES = {
  items: [{ id: 'c1', reason: '주문 상태 이름 바꾸기', at: '2026-12-14T01:00:00Z' }],
  total: 1,
  page: 1,
  size: 25,
};
const FORM = {
  groups: [
    {
      bundle: '가',
      items: [
        {
          id: 'j1',
          version: 1,
          no: 'DQ-1',
          question: '결제 수단을 몇 개로 시작할까',
          reco: 2,
          basis: [],
          options: [
            { line_id: 1, name: '하나', effect: '빠름' },
            { line_id: 2, name: '둘', effect: '넓음' },
          ],
        },
      ],
    },
  ],
};

const adapter: AxiosAdapter = (config) => {
  const [url = '', query = ''] = (config.url ?? '').split('?');
  const ok = (data: unknown) =>
    Promise.resolve({ status: 200, statusText: 'OK', data, headers: {}, config });
  const fail = (status: number) =>
    Promise.reject(
      new AxiosError('실패', 'ERR_BAD_REQUEST', config, null, {
        status,
        statusText: '',
        data: {},
        headers: new AxiosHeaders(),
        config,
      }),
    );
  if (url === '/api/v1/me') return ok(ME);
  if (url === '/api/v1/me/permissions')
    return ok({
      scope_kind: '프로젝트',
      project_id: 'p1',
      authz_version: 1,
      actions,
      project_archived: false,
      record_kind_actions: {},
    });
  if (url === '/api/v1/projects') return ok({ items: [], total: 0, page: 1, size: 50 });
  if (url === '/api/v1/projects/p1') return ok({ id: 'p1', name: '메뉴판 앱', archived: false });
  if (url === '/api/v1/projects/p1/next-work') {
    nextCalls += 1;
    return nextFails ? fail(500) : ok(NEXT);
  }
  if (url === '/api/v1/projects/p1/agent-connections') {
    connectionCalls += 1;
    return actions.includes('P-MCP-CONN') ? ok({ items: connections }) : fail(403);
  }
  if (url === '/api/v1/projects/p1/work-items') {
    const status = new URLSearchParams(query).getAll('filter').join(',');
    return ok(
      status.includes('사람 답변 대기') ? WAITING : { items: [], total: 0, page: 1, size: 25 },
    );
  }
  if (url === '/api/v1/projects/p1/change-requests') return ok(CHANGES);
  if (url === '/api/v1/projects/p1/judgment-form') return ok(FORM);
  return fail(404);
};

beforeEach(() => {
  actions = ['P-VIEW-CONTENT', 'P-BASELINE-CHANGE'];
  nextFails = false;
  nextCalls = 0;
  connections = [];
  connectionCalls = 0;
  window.localStorage.clear();
  client.defaults.adapter = adapter;
});
afterEach(() => {
  client.defaults.adapter = original;
});

function renderProject() {
  const Stub = createRoutesStub([
    {
      path: '/projects/:projectId',
      Component: () => (
        <SessionBootstrap>
          <ShellFrame nav={PROJECT_NAV} />
        </SessionBootstrap>
      ),
      children: [{ index: true, id: 'PG-PRJ-01', Component: () => <p>본문</p> }],
    },
  ]);
  render(
    <QueryClientProvider client={createQueryClient()}>
      <ThemeProvider>
        <Stub initialEntries={['/projects/p1']} />
      </ThemeProvider>
    </QueryClientProvider>,
  );
}

test('넓은 화면 첫 방문은 패널을 열고, 닫아 둔 기억과 좁은 화면은 따른다', () => {
  expect(shouldOpenAtStart(null, { desktop: true, wide: true })).toBe(true);
  expect(shouldOpenAtStart(null, { desktop: true, wide: false })).toBe(false);
  expect(shouldOpenAtStart('0', { desktop: true, wide: true })).toBe(false);
  expect(shouldOpenAtStart('1', { desktop: true, wide: false })).toBe(true);
  expect(shouldOpenAtStart('1', { desktop: false, wide: false })).toBe(false);
});

test('진행 묶음에 지금 시작할 수 있는 일과 기다리는 일을 보이고, 머리에 모드 상태를 보인다', async () => {
  renderProject();
  const panel = await screen.findByRole('dialog', { name: '에이전트' });
  const ready = await within(panel).findByRole('table', { name: '지금 시작할 수 있는 일' });
  expect(within(ready).getByRole('link', { name: '주문 목록 화면' })).toHaveAttribute(
    'href',
    '/projects/p1/work/w1',
  );
  expect(within(ready).getByText('필수')).toBeInTheDocument();
  const waiting = within(panel).getByRole('table', { name: '기다리는 일' });
  expect(within(waiting).getByRole('link', { name: '1.3 결제 수단 연동' })).toHaveAttribute(
    'href',
    '/projects/p1/work/w3',
  );
  // 내 차례가 있으면 응답 대기가 앞선다 — 변경 요청 1 + 결정 요청 1
  expect(await within(panel).findByText('응답 대기 — 답할 것 2')).toBeInTheDocument();
  // 기준 시각은 화면 공통 시각 꼴(예: 오후 5:04)
  expect(within(panel).getByText(/^기준 (오전|오후) \d{1,2}:\d\d$/)).toBeInTheDocument();
});

test('내 차례 묶음은 승인할 변경 요청과 답할 결정 요청을 보이고 주인 화면으로 잇는다', async () => {
  renderProject();
  const panel = await screen.findByRole('dialog', { name: '에이전트' });
  fireEvent.click(within(panel).getByRole('button', { name: /내 차례/ }));
  const changes = await within(panel).findByRole('table', { name: '승인할 변경 요청' });
  expect(within(changes).getByRole('link', { name: '주문 상태 이름 바꾸기' })).toHaveAttribute(
    'href',
    '/projects/p1/changes/c1',
  );
  const questions = within(panel).getByRole('table', { name: '답할 결정 요청' });
  expect(
    within(questions).getByRole('link', { name: '결제 수단을 몇 개로 시작할까' }),
  ).toHaveAttribute('href', '/projects/p1/decision-requests');
  expect(within(questions).getByText('둘')).toBeInTheDocument();
  expect(within(panel).getByRole('button', { name: /내 차례 2/ })).toBeInTheDocument();
});

test('승인 권한이 없으면 변경 요청은 내 차례에 들지 않는다', async () => {
  actions = ['P-VIEW-CONTENT'];
  renderProject();
  const panel = await screen.findByRole('dialog', { name: '에이전트' });
  fireEvent.click(within(panel).getByRole('button', { name: /내 차례/ }));
  await within(panel).findByRole('table', { name: '답할 결정 요청' });
  expect(within(panel).queryByRole('table', { name: '승인할 변경 요청' })).toBeNull();
  expect(within(panel).getByRole('button', { name: /내 차례 1/ })).toBeInTheDocument();
});

test('묶음을 읽지 못하면 그 자리에 까닭과 다시 시도를 보인다', async () => {
  nextFails = true;
  renderProject();
  const panel = await screen.findByRole('dialog', { name: '에이전트' });
  expect(await within(panel).findByText('이 묶음을 불러오지 못했습니다')).toBeInTheDocument();
  nextFails = false;
  fireEvent.click(within(panel).getByRole('button', { name: '다시 시도' }));
  await waitFor(() =>
    expect(
      within(panel).getByRole('table', { name: '지금 시작할 수 있는 일' }),
    ).toBeInTheDocument(),
  );
});

test('패널의 접기 · 닫기는 이름 있는 아이콘 단추다', async () => {
  renderProject();
  const panel = await screen.findByRole('dialog', { name: '에이전트' });
  for (const name of ['에이전트 패널 접기', '에이전트 닫기']) {
    const button = within(panel).getByRole('button', { name });
    expect(button).toHaveTextContent('');
    expect(button.querySelector('svg')).not.toBeNull();
  }
});

test('연결이 없으면 머리에 연결 안내와 세 단계, 연결하는 법으로 가는 길을 보이고 짓지 않은 자리는 없다', async () => {
  actions = [...actions, 'P-MCP-CONN'];
  renderProject();
  const panel = await screen.findByRole('dialog', { name: '에이전트' });
  expect(
    await within(panel).findByText(
      '내 PC의 AI 도구를 이 프로젝트에 연결하면, AI가 일정의 작업을 받아 초안 · 링크 · 상태를 기록하고 여기에 보입니다',
    ),
  ).toBeInTheDocument();
  const steps = within(panel).getByRole('list', { name: '연결하는 차례' });
  expect(
    within(steps)
      .getAllByRole('listitem')
      .map((item) => item.textContent),
  ).toEqual(['연결 주소 복사', 'AI 도구에 등록', '브라우저에서 허락']);
  expect(within(panel).getByRole('link', { name: '연결하는 법' })).toHaveAttribute(
    'href',
    '/projects/p1/settings?tab=agents',
  );
  // 짓지 않은 자리 — 대화 · 역할 · 모델 · 밖에서 받은 세션은 보이지 않는다
  expect(panel.textContent).not.toMatch(
    /모델|밖에서 받은 세션|연결된 에이전트가 없습니다|주고받은 말/,
  );
  expect(within(panel).queryByRole('button', { name: /^대화/ })).toBeNull();
});

test('연결이 있으면 머리에 연결 수와 마지막으로 허락한 때를 보이고 표를 잇는다', async () => {
  connections = [
    {
      id: 'a1',
      name: '내 노트북',
      client_name: '에이전트',
      scope_write: true,
      connected_at: '2026-12-15T08:04:00Z',
      state: '유효',
    },
    {
      id: 'a2',
      name: '옛 노트북',
      client_name: '에이전트',
      scope_write: false,
      connected_at: '2026-12-01T08:04:00Z',
      state: '철회됨',
      revoked_at: '2026-12-02T08:04:00Z',
    },
  ];
  actions = [...actions, 'P-MCP-CONN'];
  renderProject();
  const panel = await screen.findByRole('dialog', { name: '에이전트' });
  expect(
    await within(panel).findByText(/^연결 1 · 마지막으로 허락한 때 .+(오전|오후) \d{1,2}:\d\d$/),
  ).toBeInTheDocument();
  expect(within(panel).queryByRole('list', { name: '연결하는 차례' })).toBeNull();
  expect(
    await within(panel).findByRole('table', { name: '지금 시작할 수 있는 일' }),
  ).toBeInTheDocument();
});

test('패널을 닫았다 다시 펼치면 묶음을 새로 읽는다', async () => {
  renderProject();
  const panel = await screen.findByRole('dialog', { name: '에이전트' });
  await within(panel).findByRole('table', { name: '지금 시작할 수 있는 일' });
  const before = nextCalls;
  fireEvent.click(within(panel).getByRole('button', { name: '에이전트 닫기' }));
  fireEvent.click(screen.getByRole('button', { name: '에이전트 패널' }));
  await screen.findByRole('dialog', { name: '에이전트' });
  await waitFor(() => expect(nextCalls).toBeGreaterThan(before));
});

test('연결 권한이 없는 구성원은 연결 조회를 부르지 않고, 안내와 권한을 요청할 곳을 본다', async () => {
  renderProject();
  const panel = await screen.findByRole('dialog', { name: '에이전트' });
  expect(
    await within(panel).findByText(
      '에이전트를 연결할 권한이 없습니다 — 소유자 계정이나 역할을 줄 수 있는 관리자에게 이 프로젝트의 「에이전트 연결 맺기 · 끊기」 권한을 요청하세요',
    ),
  ).toBeInTheDocument();
  expect(
    within(panel).getByText(
      '내 PC의 AI 도구를 이 프로젝트에 연결하면, AI가 일정의 작업을 받아 초안 · 링크 · 상태를 기록하고 여기에 보입니다',
    ),
  ).toBeInTheDocument();
  expect(within(panel).queryByRole('link', { name: '연결하는 법' })).toBeNull();
  await within(panel).findByRole('table', { name: '지금 시작할 수 있는 일' });
  expect(within(panel).queryByText('이 묶음을 불러오지 못했습니다')).toBeNull();
  expect(connectionCalls).toBe(0);
});
