import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { AxiosError, AxiosHeaders, type AxiosAdapter } from 'axios';
import { createRoutesStub } from 'react-router';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { client } from '../../shared/api/client';
import { createQueryClient } from '../../shared/api/query-client';
import { ThemeProvider } from '../../shared/theme/theme-provider';
import { SessionBootstrap } from '../providers/session-bootstrap';
import { PROJECT_NAV } from './nav';
import { ShellFrame } from './shell-frame';

const ME = {
  id: '019ac0de-0000-7000-8000-000000000001',
  kind: '소유자',
  member_name: '정하람',
  org_id: '019ac0de-0000-7000-8000-0000000000aa',
  org_name: '하람 공방',
} as const;
const PROJECTS = [
  { id: 'p1', name: '메뉴판 앱', archived: false },
  { id: 'p2', name: '재고 앱', archived: true },
];

const original = client.defaults.adapter;
let actions: string[] = [];
let asked: string[] = [];

const adapter: AxiosAdapter = (config) => {
  // 쪽 · 찾기 같은 질의는 주소에 붙어 온다
  const full = config.url ?? '';
  asked.push(full);
  const [url = '', query = ''] = full.split('?');
  const ok = (data: unknown) =>
    Promise.resolve({ status: 200, statusText: 'OK', data, headers: {}, config });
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
  if (url === '/api/v1/projects') {
    const q = new URLSearchParams(query).get('q') ?? '';
    const items = PROJECTS.filter((item) => item.name.includes(q));
    return ok({ items, total: items.length, page: 1, size: 50 });
  }
  if (url === '/api/v1/projects/p1') return ok(PROJECTS[0]);
  if (url === '/api/v1/projects/p1/agent-connections') return ok({ items: [] });
  if (url === '/api/v1/projects/p1/change-requests')
    return ok({ items: [], total: 6, page: 1, size: 25 });
  if (url === '/api/v1/projects/p1/recheck-targets')
    return ok({ items: [], total: 0, page: 1, size: 25 });
  if (url === '/api/v1/projects/p1/decisions')
    return ok({ items: [], total: 4, page: 1, size: 25 });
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
  actions = [];
  asked = [];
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

test('왼쪽 메뉴 맨 위 카드가 지금 프로젝트의 이름과 표지를 보인다', async () => {
  renderProject();
  // 같은 이름의 단추가 둘이다 — 상단 바의 것과 왼쪽 메뉴 맨 위 카드
  const both = await screen.findAllByRole('button', { name: '프로젝트 바꾸기 — 지금 메뉴판 앱' });
  expect(both).toHaveLength(2);
  const card = both[1]!;
  expect(card).toHaveTextContent('메뉴판 앱');
  expect(card).toHaveTextContent('메뉴');
  expect(card).toHaveTextContent('프로젝트');
});

test('프로젝트 바꾸기는 이름으로 좁히고, 지금 프로젝트에 표시를 한다', async () => {
  renderProject();
  (await screen.findAllByRole('button', { name: '프로젝트 바꾸기 — 지금 메뉴판 앱' }))[1]?.click();
  const dialog = await screen.findByRole('dialog', { name: '프로젝트 바꾸기' });
  const current = await within(dialog).findByRole('link', { name: /메뉴판 앱/ });
  expect(current).toHaveAttribute('aria-current', 'true');
  expect(within(dialog).getByRole('link', { name: /재고 앱/ })).toHaveAttribute(
    'href',
    '/projects/p2',
  );
  expect(within(dialog).getByRole('link', { name: '대시보드에서 전체 보기' })).toHaveAttribute(
    'href',
    '/',
  );
  const search = within(dialog).getByRole('searchbox', { name: '프로젝트 찾기' });
  await waitFor(() => expect(search).toHaveFocus());
  fireEvent.change(search, { target: { value: '재고' } });
  await waitFor(() => expect(within(dialog).queryByRole('link', { name: /메뉴판 앱/ })).toBeNull());
  expect(asked.some((url) => url.includes('q=%EC%9E%AC%EA%B3%A0'))).toBe(true);
});

test('에이전트 패널은 단추로 열고 닫으며, 연결이 없으면 연결하는 법을 알린다', async () => {
  // 한 번 닫아 둔 사람 — 넓은 화면의 첫 열림은 agent-body 시험에서 본다
  actions = ['P-MCP-CONN'];
  window.localStorage.setItem('mlaa.agent.open', '0');
  renderProject();
  const button = await screen.findByRole('button', { name: '에이전트 패널' });
  expect(button).toHaveAttribute('aria-expanded', 'false');
  button.click();

  const panel = await screen.findByRole('dialog', { name: '에이전트' });
  expect(await within(panel).findByRole('link', { name: '연결하는 법' })).toBeInTheDocument();
  expect(panel).toHaveTextContent('원문은 에이전트를 돌린 PC에 있습니다');
  expect(screen.getByRole('button', { name: '에이전트 패널' })).toHaveAttribute(
    'aria-expanded',
    'true',
  );
  expect(window.localStorage.getItem('mlaa.agent.open')).toBe('1');
  // 묶음은 접고 펼 수 있고, 펴 둔 것을 기억한다
  within(panel)
    .getByRole('button', { name: /^내 차례/ })
    .click();
  await waitFor(() => expect(window.localStorage.getItem('mlaa.agent.groups')).toBe('flow,mine'));

  screen.getByRole('button', { name: '에이전트 패널' }).click();
  await waitFor(() => expect(screen.queryByRole('dialog', { name: '에이전트' })).toBeNull());
  expect(window.localStorage.getItem('mlaa.agent.open')).toBe('0');
});

test('만들기는 쓸 수 있는 기록의 만드는 자리만 보이고, 쓸 수 없으면 단추가 없다', async () => {
  actions = ['P-VIEW-CONTENT'];
  renderProject();
  await screen.findByText('본문');
  await waitFor(() => expect(asked).toContain('/api/v1/me/permissions?project_id=p1'));
  expect(screen.queryByRole('button', { name: '만들기' })).toBeNull();
});

test('만들기 메뉴는 권한이 있는 것만 싣는다', async () => {
  actions = ['P-REQ', 'P-TASK'];
  renderProject();
  (await screen.findByRole('button', { name: '만들기' })).click();
  const menu = await screen.findByRole('navigation', { name: '만들기' });
  expect(within(menu).getByRole('link', { name: '요구사항' })).toHaveAttribute(
    'href',
    '/projects/p1/requirements?panel=new-requirement',
  );
  expect(within(menu).getByRole('link', { name: '작업' })).toHaveAttribute(
    'href',
    '/projects/p1/work?panel=new-work',
  );
  expect(within(menu).queryByRole('link', { name: '의사결정 기록' })).toBeNull();
});

test('메뉴 옆에 손댈 것 수가 붙는다 — 열린 변경 요청 · 승인을 기다리는 결정만, 0이면 보이지 않는다', async () => {
  renderProject();
  const menu = await screen.findByRole('navigation', { name: '왼쪽 메뉴' });
  await waitFor(() =>
    expect(within(menu).getByRole('link', { name: /변경 요청/ })).toHaveTextContent('6'),
  );
  expect(within(menu).getByRole('link', { name: /의사결정/ })).toHaveTextContent('4');
  expect(within(menu).getByRole('link', { name: /변경 요청/ })).toHaveAccessibleName(/손댈 것 6건/);
  expect(within(menu).getByRole('link', { name: /재확인/ })).not.toHaveTextContent('0');
});
