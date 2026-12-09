import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { AxiosError, AxiosHeaders, type AxiosAdapter } from 'axios';
import { createRoutesStub } from 'react-router';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { client } from '../../../shared/api/client';
import { createQueryClient } from '../../../shared/api/query-client';
import { DashboardPage } from './dashboard-page';

const originalAdapter = client.defaults.adapter;

let seen: Array<{ call: string; body: Record<string, unknown> }> = [];
let projects: Array<{ id: string; name: string }> = [];
let createStatus = 201;
let summaryFails = false;

/** 계약 모양의 대역 응답 — 프로젝트 목록 · 만들기 */
const adapter: AxiosAdapter = (config) => {
  const [path] = (config.url ?? '').split('?');
  const call = `${config.method?.toUpperCase()} ${path}`;
  seen.push({ call, body: typeof config.data === 'string' ? JSON.parse(config.data) : {} });
  const ok = (status: number, data: unknown) =>
    Promise.resolve({ status, statusText: '', data, headers: {}, config });
  if (call === 'GET /api/v1/projects') {
    return ok(200, { items: projects, total: projects.length, page: 1, size: 25 });
  }
  if (call === 'GET /api/v1/me/home-summary') {
    if (summaryFails) {
      return Promise.reject(
        new AxiosError('실패', 'ERR_BAD_REQUEST', config, null, {
          status: 403,
          statusText: '',
          data: {},
          headers: new AxiosHeaders(),
          config,
        }),
      );
    }
    return ok(200, summary());
  }
  if (call === 'POST /api/v1/projects' && createStatus === 201) {
    return ok(201, { id: 'p-new', version: 1 });
  }
  return Promise.reject(
    new AxiosError('실패', 'ERR_BAD_REQUEST', config, null, {
      status: createStatus,
      statusText: '',
      data: {},
      headers: new AxiosHeaders(),
      config,
    }),
  );
};

const ZERO_WORK = {
  차단: 0,
  '사람 답변 대기': 0,
  '승인 필요': 0,
  '재확인 필요': 0,
  '진행 중': 0,
  '다음 예정': 0,
  '준비 안 됨': 0,
  완료: 0,
};

/** 계약 모양의 홈 요약 — p1: 막힌 작업 1 · 진행 중 2, 변경 요청 2(내 몫 1), 결정 제안 1 */
function summary() {
  const open = (total: number, mine: number) => ({ total, mine });
  return {
    items: projects.map((project) => ({
      project_id: project.id,
      name: project.name,
      archived: false,
      work_counts: { ...ZERO_WORK, 차단: 1, '진행 중': 2 },
      open: {
        '변경 요청': open(2, 1),
        '결정 제안': open(1, 0),
        '재확인 대상': open(0, 0),
      },
    })),
    total: projects.length,
    page: 1,
    size: 50,
    totals: {
      work_counts: { ...ZERO_WORK, 차단: 1, '진행 중': 2 },
      open: {
        '변경 요청': open(2, 1),
        '결정 제안': open(1, 0),
        '재확인 대상': open(0, 0),
      },
    },
    pending: {
      total: 1,
      ages: { 오늘: 0, '1~3일': 1, '4~7일': 0, '7일 넘음': 0 },
      items: [
        {
          kind: '변경 요청',
          project_id: 'p1',
          project_name: 'MLAA',
          ref_id: 'c1',
          title: '문구를 다듬는다',
          at: '2026-12-07T09:00:00Z',
        },
      ],
    },
  };
}

beforeEach(() => {
  summaryFails = false;
  seen = [];
  projects = [{ id: 'p1', name: 'MLAA' }];
  createStatus = 201;
  client.defaults.adapter = adapter;
});

afterEach(() => {
  client.defaults.adapter = originalAdapter;
});

function renderDashboard(canCreate: boolean, entry = '/') {
  const Stub = createRoutesStub([
    { path: '/', Component: () => <DashboardPage canCreate={canCreate} /> },
    { path: '/projects/:projectId', Component: () => <p>프로젝트 화면</p> },
  ]);
  render(
    <QueryClientProvider client={createQueryClient()}>
      <Stub initialEntries={[entry]} />
    </QueryClientProvider>,
  );
}

test('내가 볼 수 있는 프로젝트를 줄로 보이고, 이름을 누르면 그 프로젝트로 간다', async () => {
  renderDashboard(true);

  const link = await screen.findByRole('link', { name: 'MLAA' });
  expect(link).toHaveAttribute('href', '/projects/p1');
  expect(screen.getByText('1건')).toBeInTheDocument();
});

test('볼 수 있는 프로젝트가 없으면 빈 상태 글을 보인다', async () => {
  projects = [];
  renderDashboard(true);

  expect(await screen.findByText(/볼 수 있는 프로젝트가 없습니다/)).toBeInTheDocument();
});

test('프로젝트를 만들 권한이 없으면 만들기 단추가 보이지 않는다 — 주소로 열어도 뜨지 않는다', async () => {
  renderDashboard(false, '/?dialog=new-project');

  await screen.findByRole('link', { name: 'MLAA' });
  expect(screen.queryByRole('button', { name: '프로젝트 만들기' })).toBeNull();
  expect(screen.queryByLabelText('프로젝트 이름')).toBeNull();
});

test('이름을 비우면 만들지 않고 칸 아래에 알린다', async () => {
  renderDashboard(true, '/?dialog=new-project');
  fireEvent.change(await screen.findByLabelText('프로젝트 이름'), { target: { value: '   ' } });

  screen.getByRole('button', { name: '만들기' }).click();

  expect(await screen.findByText('프로젝트 이름을 적어 주세요')).toBeInTheDocument();
  expect(seen.map((item) => item.call)).not.toContain('POST /api/v1/projects');
});

test('이름만 적어 만들면 그 프로젝트가 열린다 — 앞뒤 빈칸은 뗀다', async () => {
  renderDashboard(true);
  (await screen.findByRole('button', { name: '프로젝트 만들기' })).click();
  fireEvent.change(await screen.findByLabelText('프로젝트 이름'), {
    target: { value: ' 새 프로젝트 ' },
  });
  screen.getByRole('button', { name: '만들기' }).click();

  expect(await screen.findByText('프로젝트 화면')).toBeInTheDocument();
  expect(seen.find((item) => item.call === 'POST /api/v1/projects')!.body).toEqual({
    name: '새 프로젝트',
  });
});

test('서버가 이름을 받지 않으면 이름 칸 아래에 알리고 적은 값은 그대로 둔다', async () => {
  createStatus = 422;
  renderDashboard(true, '/?dialog=new-project');
  fireEvent.change(await screen.findByLabelText('프로젝트 이름'), { target: { value: 'MLAA' } });
  screen.getByRole('button', { name: '만들기' }).click();

  expect(await screen.findByText(/이 이름으로는 만들 수 없습니다/)).toBeInTheDocument();
  expect(screen.getByLabelText('프로젝트 이름')).toHaveValue('MLAA');
});

test('만들 권한이 없으면 까닭을 양식 위에 보인다', async () => {
  createStatus = 403;
  renderDashboard(true, '/?dialog=new-project');
  fireEvent.change(await screen.findByLabelText('프로젝트 이름'), { target: { value: '새 것' } });
  screen.getByRole('button', { name: '만들기' }).click();

  expect(await screen.findByRole('alert')).toHaveTextContent('프로젝트를 만들 권한이 없습니다');
});

test('프로젝트 표는 서버 쪽 나누기로 한 쪽 50줄을 읽는다', async () => {
  const urls: string[] = [];
  const base = client.defaults.adapter as AxiosAdapter;
  client.defaults.adapter = (config) => {
    urls.push(config.url ?? '');
    return base(config);
  };
  renderDashboard(false);
  expect(await screen.findByRole('link', { name: 'MLAA' })).toBeInTheDocument();
  expect(urls.some((url) => /page=1/.test(url) && /size=50/.test(url))).toBe(true);
  // 받지 않는 조건(찾기 · 거르기 · 묶기)은 보내지 않는다
  expect(urls.every((url) => !/[?&](q|filter|group)=/.test(url))).toBe(true);
});

test('읽은 시각과 다시 불러오기를 보이고, 다시 불러오면 목록을 다시 읽는다', async () => {
  renderDashboard(false);
  await screen.findByRole('link', { name: 'MLAA' });
  expect(await screen.findByText(/기준$/)).toBeInTheDocument();
  const before = seen.filter((entry) => entry.call === 'GET /api/v1/projects').length;
  fireEvent.click(screen.getByRole('button', { name: '다시 불러오기' }));
  await vi.waitFor(() =>
    expect(seen.filter((entry) => entry.call === 'GET /api/v1/projects').length).toBeGreaterThan(
      before,
    ),
  );
});

test('보기를 카드로 바꾸면 같은 프로젝트를 카드로 보이고 이름이 그 프로젝트로 잇는다', async () => {
  renderDashboard(false);
  await screen.findByRole('link', { name: 'MLAA' });
  fireEvent.click(screen.getByRole('tab', { name: '카드' }));
  const link = await screen.findByRole('link', { name: 'MLAA' });
  expect(link).toHaveAttribute('href', '/projects/p1');
  expect(screen.queryByRole('table', { name: '프로젝트 표' })).not.toBeInTheDocument();
});

test('내가 처리할 일 · 먼저 볼 것 · 프로젝트별 열린 일을 서버가 센 값 그대로 보이고, 수가 주인 화면으로 잇는다', async () => {
  renderDashboard(false);
  const pending = await screen.findByRole('region', { name: '내가 처리할 일' });
  expect(pending).toHaveTextContent('1건');
  expect(pending).toHaveTextContent('변경 요청');
  const first = screen.getByRole('region', { name: '먼저 볼 것' });
  expect(within(first).getByRole('link')).toHaveAttribute('href', '/projects/p1/changes');
  expect(first).toHaveTextContent('문구를 다듬는다');
  expect(first).toHaveTextContent('MLAA');
  const grid = screen.getByRole('region', { name: '열린 일 모아 보기' });
  expect(within(grid).getByRole('link', { name: '2 (1)' })).toHaveAttribute(
    'href',
    '/projects/p1/changes',
  );
  expect(within(grid).getByRole('link', { name: '1' })).toHaveAttribute(
    'href',
    '/projects/p1/decisions?status=%EC%A0%9C%EC%95%88',
  );
});

test('프로젝트 표에 작업 상태 띠 · 막힌 작업 · 내가 처리할 일이 붙고 막힌 작업이 작업 화면으로 잇는다', async () => {
  renderDashboard(false);
  const table = await screen.findByRole('table', { name: '프로젝트 표' });
  await within(table).findByRole('img', { name: '차단 1 · 진행 중 2' });
  expect(within(table).getByRole('columnheader', { name: '내가 처리할 일' })).toBeInTheDocument();
  expect(within(table).getByRole('link', { name: '1' })).toHaveAttribute(
    'href',
    '/projects/p1/work?status=%EC%B0%A8%EB%8B%A8',
  );
});

test('요약을 읽지 못해도 프로젝트 표는 그대로 보이고 다시 시도를 안내한다', async () => {
  summaryFails = true;
  renderDashboard(false);
  expect(await screen.findByRole('link', { name: 'MLAA' })).toBeInTheDocument();
  expect(await screen.findByText(/요약을 불러오지 못했습니다/)).toBeInTheDocument();
  expect(screen.queryByRole('columnheader', { name: '내가 처리할 일' })).toBeNull();
});
