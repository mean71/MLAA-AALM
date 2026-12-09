import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { AxiosError, AxiosHeaders, type AxiosAdapter } from 'axios';
import { createRoutesStub } from 'react-router';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { client } from '../../../shared/api/client';
import { createQueryClient } from '../../../shared/api/query-client';
import { ProjectDashboardPage } from './project-dashboard-page';

const originalAdapter = client.defaults.adapter;
let seen: string[] = [];
let failWork = false;

/** 계약 모양의 대역 응답 — 주인 목록 조회가 주는 전체 수만 쓴다 */
const adapter: AxiosAdapter = (config) => {
  const url = config.url ?? '';
  const [path] = url.split('?');
  seen.push(url);
  const ok = (data: unknown) =>
    Promise.resolve({ status: 200, statusText: '', data, headers: {}, config });
  const params = new URLSearchParams(url.split('?')[1] ?? '');
  const page = (items: unknown[], total: number) => ok({ items, total, page: 1, size: 25 });
  if (path?.endsWith('/change-requests')) return page([], 3);
  if (path?.endsWith('/recheck-targets')) return page([], 5);
  if (path?.endsWith('/next-work'))
    return page([{ id: 'w9', version: 1, name: '다음에 할 일', moscow: '필수' }], 1);
  if (path?.endsWith('/work-items')) {
    if (failWork)
      return Promise.reject(
        new AxiosError('실패', 'ERR_BAD_REQUEST', config, null, {
          status: 500,
          statusText: '',
          data: {},
          headers: new AxiosHeaders(),
          config,
        }),
      );
    const status = params.get('filter') ?? '';
    if (status.includes('parent:eq:none'))
      return page(
        [{ id: 'w1', no: 'W-1', title: '설계', wbs_no: '1', children_done: 2, children_left: 4 }],
        1,
      );
    return page([], status.includes('완료') ? 7 : status.includes('차단') ? 2 : 0);
  }
  if (path?.endsWith('/requirements')) return page([], params.get('state') === '승인' ? 11 : 4);
  return Promise.reject(new AxiosError('없음', 'ERR_BAD_REQUEST', config));
};

beforeEach(() => {
  seen = [];
  failWork = false;
  client.defaults.adapter = adapter;
});
afterEach(() => {
  client.defaults.adapter = originalAdapter;
});

function renderPage() {
  const Stub = createRoutesStub([
    { path: '/projects/:projectId', Component: () => <ProjectDashboardPage projectId="p1" /> },
  ]);
  render(
    <QueryClientProvider client={createQueryClient()}>
      <Stub initialEntries={['/projects/p1']} />
    </QueryClientProvider>,
  );
}

test('열린 변경 요청 · 재확인 대상의 수를 주인 화면으로 가는 링크로 보인다', async () => {
  renderPage();
  const changes = await screen.findByRole('link', { name: /열린 변경 요청/ });
  expect(changes).toHaveAttribute('href', '/projects/p1/changes');
  expect(await within(changes).findByText('3')).toBeInTheDocument();
  const rechecks = screen.getByRole('link', { name: /열린 재확인 대상/ });
  expect(rechecks).toHaveAttribute('href', '/projects/p1/rechecks');
  expect(await within(rechecks).findByText('5')).toBeInTheDocument();
});

test('작업 상태 분포는 상태마다 센 수를 글로 보이고, 누르면 그 상태의 작업 목록으로 간다', async () => {
  renderPage();
  const done = await screen.findByRole('link', { name: /완료\s*7/ });
  expect(done).toHaveAttribute('href', '/projects/p1/work?status=%EC%99%84%EB%A3%8C');
  expect(screen.getByRole('link', { name: /차단\s*2/ })).toBeInTheDocument();
  // 읽은 시각과 다시 불러오기가 보인다
  expect(await screen.findByText(/기준$/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: '다시 불러오기' })).toBeInTheDocument();
});

test('그림 보기를 요구로 바꾸면 요구의 상태 · 우선순위 · 릴리스별 수를 센다', async () => {
  renderPage();
  fireEvent.click(await screen.findByRole('tab', { name: '요구' }));
  const approved = await screen.findByRole('link', { name: /승인\s*11/ });
  expect(approved).toHaveAttribute('href', '/projects/p1/requirements?state=%EC%8A%B9%EC%9D%B8');
  expect(seen.some((url) => /requirements\?.*release=R1/.test(url))).toBe(true);
});

test('WBS 요소별 진척과 다음 작업을 주인 화면으로 가는 링크와 함께 보인다', async () => {
  renderPage();
  expect(await screen.findByRole('link', { name: /설계/ })).toHaveAttribute(
    'href',
    '/projects/p1/work/w1',
  );
  expect(await screen.findByRole('link', { name: '다음에 할 일' })).toHaveAttribute(
    'href',
    '/projects/p1/work/w9',
  );
  expect(screen.getByRole('link', { name: 'WBS · 일정 전체 보기' })).toHaveAttribute(
    'href',
    '/projects/p1/work',
  );
});

test('없는 자료(시험 · 위험 · 작업 없는 수용 기준 · 네트워크도)는 빈 상자나 0으로 그리지 않는다', async () => {
  renderPage();
  await screen.findByRole('heading', { name: '프로젝트 대시보드' });
  expect(screen.queryByText(/시험/)).not.toBeInTheDocument();
  expect(screen.queryByText(/위험/)).not.toBeInTheDocument();
  expect(screen.queryByText(/네트워크도/)).not.toBeInTheDocument();
  expect(screen.queryByText(/수용 기준이 없는/)).not.toBeInTheDocument();
});

test('작업 조회가 실패하면 오류 안내와 다시 시도를 보인다', async () => {
  failWork = true;
  renderPage();
  expect(await screen.findAllByRole('alert')).not.toHaveLength(0);
});
