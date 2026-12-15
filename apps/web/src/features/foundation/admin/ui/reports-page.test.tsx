import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { type AxiosAdapter } from 'axios';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { client } from '../../../../shared/api/client';
import type { OpsReport } from '../../../../shared/api/generated/types.gen';
import { createQueryClient } from '../../../../shared/api/query-client';
import { ReportsPage, changedText } from './reports-page';

let items: OpsReport[];
let seen: Array<{ call: string; query: string; body: Record<string, unknown> }> = [];
let listStatus = 200;
/** 상태 바꾸기가 「바뀌지 않음」으로 돌려줄 보고 */
let stuck: string[] = [];
const originalAdapter = client.defaults.adapter;

const A = '019ac0de-0000-7000-8000-0000000000a1';
const B = '019ac0de-0000-7000-8000-0000000000b2';
const C = '019ac0de-0000-7000-8000-0000000000c3';

/** 서버와 같은 거르기 — status:열린 것은 닫힘이 아닌 것 */
function filtered(query: string): OpsReport[] {
  const wanted = /status:([^&]+)/.exec(decodeURIComponent(query).replace(/\+/g, ' '))?.[1];
  if (!wanted) return items;
  return items.filter((item) =>
    wanted === '열린 것' ? item.status !== '닫힘' : item.status === wanted,
  );
}

const adapter: AxiosAdapter = (config) => {
  const [path, inUrl = ''] = (config.url ?? '').split('?');
  const call = `${config.method?.toUpperCase()} ${path}`;
  const params = (config.params ?? {}) as Record<string, unknown>;
  const query =
    inUrl ||
    Object.entries(params)
      .map(([key, value]) => `${key}=${Array.isArray(value) ? value.join(',') : String(value)}`)
      .join('&');
  const body = typeof config.data === 'string' ? JSON.parse(config.data) : {};
  // 조건은 주소에 실려 온다 — 읽기 쉽게 풀어 적어 둔다
  seen.push({ call, query: decodeURIComponent(query), body });
  const answer = (status: number, data: unknown) =>
    status < 400
      ? Promise.resolve({ status, statusText: '', data, headers: {}, config })
      : Promise.reject(
          Object.assign(new Error('fail'), {
            isAxiosError: true,
            config,
            response: { status, statusText: '', data, headers: {}, config },
          }),
        );
  if (call === 'GET /api/v1/ops/reports') {
    if (listStatus !== 200) {
      return answer(listStatus, {
        type: 'https://mlaa.dev/problems/action_not_permitted',
        title: '권한이 없습니다',
        status: listStatus,
      });
    }
    const rows = filtered(query);
    return answer(200, {
      items: rows,
      total: rows.length,
      page: 1,
      size: 50,
      counts: (['접수됨', '확인 중', '답함', '닫힘'] as const).map((status) => ({
        status,
        total: items.filter((item) => item.status === status).length,
      })),
    });
  }
  if (call === 'POST /api/v1/ops/reports/status') {
    const ids = body.ids as string[];
    const changed = ids.filter((id) => !stuck.includes(id));
    items = items.map((item) =>
      changed.includes(item.id) ? { ...item, status: body.status as OpsReport['status'] } : item,
    );
    return answer(200, {
      status: body.status,
      changed,
      unchanged: ids.length - changed.length,
      changed_at: '2026-12-15T02:00:00Z',
    });
  }
  return answer(200, {});
};

beforeEach(() => {
  seen = [];
  listStatus = 200;
  stuck = [];
  items = [
    {
      id: A,
      kind: '일반 문의',
      title: '저장이 안 됩니다',
      body: '요구를 저장하면 멈춥니다\nhttps://example.com/x\n\n보던 화면: /projects/p1/requirements',
      status: '접수됨',
      sent_at: '2026-12-15T01:00:00Z',
      reporter_name: '김보고',
      service_version: '0.4.1',
      web_version: 'abc1234',
      browser: 'Browser/1.0',
      region: 'ko-KR',
    },
    {
      id: B,
      kind: '개선 의견',
      title: '목록이 느립니다',
      body: '요구 목록',
      status: '확인 중',
      sent_at: '2026-12-14T01:00:00Z',
      service_version: '0.4.1',
    },
    {
      id: C,
      kind: '일반 문의',
      title: '끝난 일',
      body: '닫힌 보고',
      status: '닫힘',
      sent_at: '2026-12-13T01:00:00Z',
      reporter_name: '박보고',
      service_version: '0.4.0',
    },
  ];
  client.defaults.adapter = adapter;
});

afterEach(() => {
  client.defaults.adapter = originalAdapter;
});

function open() {
  render(
    <QueryClientProvider client={createQueryClient()}>
      <ReportsPage />
    </QueryClientProvider>,
  );
}

/** 표는 읽는 동안에도 뼈대로 그려진다 — 줄이 온 뒤의 표를 돌려준다 */
async function loaded(text = '저장이 안 됩니다'): Promise<HTMLElement> {
  await screen.findAllByText(text, {}, { timeout: 5000 });
  return screen.getByRole('table', { name: '보고 표' });
}

test('열린 것 탭이 기본이고 탭마다 건수를 보인다 — 열린 것은 닫힘이 아닌 것의 합, 모두는 합', async () => {
  open();
  const table = await loaded();

  expect(seen[0].query).toContain('status:열린 것');
  const tabs = within(screen.getByRole('tablist', { name: '처리 상태' })).getAllByRole('tab');
  expect(tabs.map((tab) => tab.getAttribute('aria-label'))).toEqual([
    '열린 것 2',
    '접수됨 1',
    '확인 중 1',
    '답함 0',
    '닫힘 1',
    '모두 3',
  ]);
  expect(tabs[0]).toHaveAttribute('aria-selected', 'true');
  expect(screen.getByText('2건 — 접수됨 1 · 확인 중 1 · 답함 0')).toBeInTheDocument();
  // 열 — 고르기 · 보고 ID(앞 8자) · 종류 · 제목 · 작성자 · 작성 시각 · 처리 상태
  expect(
    within(table)
      .getAllByRole('columnheader')
      .map((cell) => cell.textContent),
  ).toEqual(['', '보고 ID', '종류', '제목', '작성자', '작성 시각', '처리 상태']);
  expect(within(table).getByRole('checkbox', { name: '이 쪽의 보고 모두 고르기' })).toBeVisible();
  expect(within(table).getAllByText('019ac0de')).toHaveLength(2);
  expect(within(table).getByText('문제 보고')).toBeInTheDocument();
  expect(within(table).getByText('개선 의견')).toBeInTheDocument();
  expect(within(table).queryByText('끝난 일')).toBeNull();
  expect(
    screen.getByText(/서비스 관리 화면에는 조직의 기획 내용이 나오지 않습니다/),
  ).toBeInTheDocument();
});

test('탭을 바꾸면 그 상태로 다시 읽고, 줄이 없으면 빈 글을 보인다', async () => {
  open();
  await loaded();

  fireEvent.click(screen.getByRole('tab', { name: '답함 0' }));
  expect(await screen.findByText('이 상태의 보고가 없습니다')).toBeInTheDocument();
  expect(seen.at(-1)?.query).toContain('status:답함');

  fireEvent.click(screen.getByRole('tab', { name: '모두 3' }));
  await loaded('끝난 일');
  expect(seen.at(-1)?.query).not.toContain('status');
});

test('줄을 펼치면 보낸 글 그대로와 버전 정보 · 작성자를 보이고, 없는 값은 「—」로 보인다', async () => {
  open();
  const table = await loaded();

  const expand = within(table).getByRole('button', { name: '보고 저장이 안 됩니다 펼치기' });
  expect(expand).toHaveAttribute('aria-expanded', 'false');
  fireEvent.click(expand);
  expect(expand).toHaveAttribute('aria-expanded', 'true');
  // 줄 바꿈을 살리고 링크로 바꾸지 않는다
  const body = within(table).getByText(/요구를 저장하면 멈춥니다/);
  expect(body.textContent).toBe(
    '요구를 저장하면 멈춥니다\nhttps://example.com/x\n\n보던 화면: /projects/p1/requirements',
  );
  expect(within(table).queryByRole('link')).toBeNull();
  expect(within(table).getByText('서비스 버전').parentElement?.textContent).toBe(
    '서비스 버전 0.4.1',
  );
  expect(within(table).getByText('화면 버전').parentElement?.textContent).toBe('화면 버전 abc1234');
  expect(within(table).getByText(/^김보고 · /)).toBeInTheDocument();

  fireEvent.click(within(table).getByRole('button', { name: '보고 목록이 느립니다 펼치기' }));
  const versions = within(table).getAllByText('브라우저');
  expect(versions[1].parentElement?.textContent).toBe('브라우저 —');
  expect(within(table).getByText(/^— · /)).toBeInTheDocument();
});

test('펼친 줄의 편집으로 처리 상태를 바꾼다 — 지금 상태와 같으면 단추가 꺼져 있고, 바꾼 뒤 초점은 그 줄로 간다', async () => {
  open();
  const table = await loaded();
  fireEvent.click(within(table).getByRole('button', { name: '보고 저장이 안 됩니다 펼치기' }));
  fireEvent.click(within(table).getByRole('button', { name: '편집' }));

  const select = within(table).getByLabelText('처리 상태');
  expect(select).toHaveValue('접수됨');
  expect(select).toHaveFocus();
  const apply = within(table).getByRole('button', { name: '처리 상태 바꾸기' });
  expect(apply).toBeDisabled();

  // 취소하면 편집이 닫히고 초점이 편집 단추로 돌아온다
  fireEvent.click(within(table).getByRole('button', { name: '취소' }));
  await waitFor(() => expect(within(table).getByRole('button', { name: '편집' })).toHaveFocus());

  fireEvent.click(within(table).getByRole('button', { name: '편집' }));
  fireEvent.change(within(table).getByLabelText('처리 상태'), { target: { value: '확인 중' } });
  fireEvent.click(within(table).getByRole('button', { name: '처리 상태 바꾸기' }));

  expect(await screen.findByText('상태를 바꿨습니다')).toHaveAttribute('role', 'status');
  const sent = seen.find((item) => item.call === 'POST /api/v1/ops/reports/status');
  expect(sent?.body).toEqual({ ids: [A], status: '확인 중' });
  // 목록과 건수를 다시 읽었다
  expect(await screen.findByRole('tab', { name: '확인 중 2' })).toBeInTheDocument();
  expect(screen.getByRole('tab', { name: '접수됨 0' })).toBeInTheDocument();
  await waitFor(() =>
    expect(
      within(table).getByRole('button', { name: '보고 저장이 안 됩니다 펼치기' }),
    ).toHaveFocus(),
  );
  expect(within(table).queryByLabelText('처리 상태')).toBeNull();
});

test('여러 건을 골라 한 번에 바꾸고 결과를 수로 알린다 — 바꾼 뒤 고름을 비운다', async () => {
  stuck = [B];
  open();
  const table = await loaded();
  expect(screen.queryByRole('group', { name: '고른 보고의 처리 상태' })).toBeNull();

  fireEvent.click(within(table).getByRole('checkbox', { name: '보고 저장이 안 됩니다 고르기' }));
  expect(screen.getByText('1건 고름')).toBeInTheDocument();
  fireEvent.click(within(table).getByRole('checkbox', { name: '이 쪽의 보고 모두 고르기' }));
  const bulk = screen.getByRole('group', { name: '고른 보고의 처리 상태' });
  expect(within(bulk).getByText('2건 고름')).toBeInTheDocument();
  fireEvent.change(within(bulk).getByLabelText('처리 상태'), { target: { value: '답함' } });
  fireEvent.click(within(bulk).getByRole('button', { name: '처리 상태 바꾸기' }));

  expect(await screen.findByText('1건을 바꿨습니다 · 1건은 그대로입니다')).toHaveAttribute(
    'role',
    'status',
  );
  const sent = seen.find((item) => item.call === 'POST /api/v1/ops/reports/status');
  expect(sent?.body).toEqual({ ids: [A, B], status: '답함' });
  expect(screen.queryByRole('group', { name: '고른 보고의 처리 상태' })).toBeNull();
  expect(await screen.findByRole('tab', { name: '답함 1' })).toBeInTheDocument();
  for (const box of within(table).getAllByRole('checkbox')) expect(box).not.toBeChecked();
});

test('여러 건 결과의 글 — 그대로인 것이 없으면 덧붙이지 않는다', () => {
  expect(changedText(3, 0)).toBe('3건을 바꿨습니다');
  expect(changedText(2, 1)).toBe('2건을 바꿨습니다 · 1건은 그대로입니다');
});

test('권한이 없으면(403) 표 대신 권한 없음을 보인다', async () => {
  listStatus = 403;
  open();

  expect(await screen.findByText('문제 보고를 처리할 권한이 없습니다.')).toBeInTheDocument();
  expect(screen.queryByRole('table')).toBeNull();
});

test('불러오지 못하면 오류와 다시 시도를 보이고, 다시 시도하면 읽는다', async () => {
  listStatus = 503;
  open();

  expect(await screen.findByText('문제 보고를 불러오지 못했습니다')).toBeInTheDocument();
  listStatus = 200;
  fireEvent.click(screen.getByRole('button', { name: /다시 시도/ }));
  await loaded();
});
