import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { AxiosAdapter } from 'axios';
import { createRoutesStub } from 'react-router';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { client } from '../../../shared/api/client';
import { createQueryClient } from '../../../shared/api/query-client';
import { TableEditPanel } from './table-edit-panel';

const original = client.defaults.adapter;
const sent: { method: string; path: string; body: unknown }[] = [];
let canWrite = true;
let approved = false;

const table = () => ({
  id: 't1',
  no: 'TBL-0001',
  title: '계정',
  version: 2,
  state: approved ? '승인' : '초안',
  ...(approved ? { approved_version: 2 } : {}),
  description: '로그인하는 사람',
  field_values: {
    'tbl.lname': '계정',
    'tbl.pname': 'member_account',
    'tbl.type': '기본',
    'tbl.view': '둘 다',
    'tbl.subject': '그룹·계정',
  },
});
const column = {
  id: 'c1',
  no: 'COL-0001',
  title: '계정 ID',
  version: 1,
  state: '초안',
  field_values: {
    'col.table': 't1',
    'col.order': 1,
    'col.lname': '계정 ID',
    'col.ldomain': '식별자',
    'col.pname': 'id',
    'col.ptype': 'uuid',
    'col.notnull': true,
    'col.pii': false,
    'col.enc': false,
    'col.view': '둘 다',
  },
};
const recordView = () => ({
  ...table(),
  kind: '테이블',
  project_id: 'p1',
  record_version_at: '2026-12-17T00:00:00Z',
});

const adapter: AxiosAdapter = async (config) => {
  const url = new URL(config.url ?? '', 'http://x');
  const method = (config.method ?? 'get').toLowerCase();
  const reply = (data: unknown, status = 200) => ({
    status,
    statusText: '',
    headers: {},
    config,
    data,
  });
  if (method !== 'get') {
    sent.push({
      method,
      path: url.pathname,
      body: typeof config.data === 'string' ? JSON.parse(config.data) : config.data,
    });
    if (url.pathname.endsWith('/change-requests')) return reply({ id: 'cr1' }, 201);
    return reply({ ...recordView(), version: 3 });
  }
  if (url.pathname.endsWith('/table-detail'))
    return reply({
      table: table(),
      columns: [column],
      relations: [],
      constraints: [
        {
          id: 'k1',
          no: 'TCN-0001',
          version: 1,
          state: '초안',
          field_values: {
            'tcn.table': 't1',
            'tcn.kind': '기본 키',
            tcnc_lines: [{ 'tcc.col': 'c1' }],
          },
        },
      ],
      indexes: [],
      column_referrers: [],
    });
  if (url.pathname.endsWith('/me/permissions'))
    return reply({
      actions: canWrite ? ['P-DATA-DESIGN-WRITE'] : [],
      record_kind_actions: {},
    });
  if (url.pathname.endsWith('/records/t1')) return reply(recordView());
  if (url.pathname.endsWith('/data-design/erd'))
    return reply({ tables: [table()], columns: [], relations: [] });
  return reply({ items: [], total: 0, page: 1, size: 50 });
};

beforeEach(() => {
  client.defaults.adapter = adapter;
  sent.length = 0;
  canWrite = true;
  approved = false;
});
afterEach(() => {
  client.defaults.adapter = original;
});

const open = (onClose = () => {}) => {
  const Stub = createRoutesStub([
    {
      path: '/',
      Component: () => (
        <>
          <button type="button">그림의 빈 곳</button>
          <TableEditPanel projectId="p1" tableId="t1" onClose={onClose} />
        </>
      ),
    },
  ]);
  render(
    <QueryClientProvider client={createQueryClient()}>
      <Stub initialEntries={['/']} />
    </QueryClientProvider>,
  );
};

describe('[0048 7-12] ERD 상자를 두 번 눌러 여는 테이블 카드', () => {
  test('열면 그 테이블의 칸과 컬럼이 보이고, Esc · 패널 밖 누름으로 닫힌다', async () => {
    const onClose = vi.fn();
    open(onClose);
    const panel = await screen.findByRole(
      'region',
      { name: 'TBL-0001 계정 테이블 카드' },
      { timeout: 5000 }, // 첫 그리기는 조회 둘(권한 · 테이블)을 기다림 — 전체 시험이 바쁠 때도 넉넉히
    );
    expect(within(panel).getByText('member_account')).toBeTruthy();
    expect(within(panel).getByText(/주제 영역 그룹·계정/)).toBeTruthy();
    // 키 표지 — 기본 키 제약 줄에 있는 컬럼은 PK
    expect(within(panel).getByText('PK')).toBeTruthy();
    expect(within(panel).getByRole('table', { name: 'TBL-0001 계정의 컬럼' })).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.pointerDown(screen.getByRole('button', { name: '그림의 빈 곳' }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  test('초안은 [고치기] → [저장]으로 바로 저장한다(기존 기록 쓰기)', async () => {
    open();
    const panel = await screen.findByRole(
      'region',
      { name: 'TBL-0001 계정 테이블 카드' },
      { timeout: 5000 }, // 첫 그리기는 조회 둘(권한 · 테이블)을 기다림 — 전체 시험이 바쁠 때도 넉넉히
    );
    fireEvent.click(within(panel).getByRole('button', { name: '편집' }));
    fireEvent.click(within(panel).getByRole('button', { name: '고치기' }));
    const [name] = await within(panel).findAllByLabelText(/이름/, { selector: 'input' });
    fireEvent.change(name, { target: { value: '회원 계정' } });
    fireEvent.click(within(panel).getByRole('button', { name: '저장' }));
    expect(await within(panel).findByText(/저장했습니다/)).toBeTruthy();
    expect(sent.map((item) => `${item.method} ${item.path}`)).toContain('put /api/v1/records/t1');
  });

  test('승인본은 [고치기]가 없고 [변경 요청으로 올리기]로 담아 변경 요청 한 건을 올린다', async () => {
    approved = true;
    open();
    const panel = await screen.findByRole(
      'region',
      { name: 'TBL-0001 계정 테이블 카드' },
      { timeout: 5000 }, // 첫 그리기는 조회 둘(권한 · 테이블)을 기다림 — 전체 시험이 바쁠 때도 넉넉히
    );
    fireEvent.click(within(panel).getByRole('button', { name: '편집' }));
    expect(within(panel).queryByRole('button', { name: '고치기' })).toBeNull();
    fireEvent.click(within(panel).getByRole('button', { name: '변경 요청으로 올리기' }));
    const [name] = await within(panel).findAllByLabelText(/이름/, { selector: 'input' });
    fireEvent.change(name, { target: { value: '회원 계정' } });
    fireEvent.click(within(panel).getByRole('button', { name: '바뀌는 것에 담기' }));
    const submit = await within(panel).findByRole('button', { name: /올리기/ });
    fireEvent.click(submit);
    expect(await within(panel).findByText(/변경 요청으로 올렸습니다/)).toBeTruthy();
    expect(sent.some((item) => item.path.endsWith('/change-requests'))).toBe(true);
    expect(sent.some((item) => item.method === 'put')).toBe(false);
  });

  test('[편집]을 켜면 [＋ 컬럼]으로 컬럼을 더하고, 초안 컬럼은 지우기 확인 뒤 휴지통으로 옮긴다', async () => {
    open();
    const panel = await screen.findByRole(
      'region',
      { name: 'TBL-0001 계정 테이블 카드' },
      { timeout: 5000 }, // 첫 그리기는 조회 둘(권한 · 테이블)을 기다림 — 전체 시험이 바쁠 때도 넉넉히
    );
    expect(within(panel).queryByRole('button', { name: '＋ 컬럼' })).toBeNull();
    fireEvent.click(within(panel).getByRole('button', { name: '편집' }));
    fireEvent.click(within(panel).getByRole('button', { name: '＋ 컬럼' }));
    expect(await within(panel).findByRole('complementary', { name: '컬럼 더하기' })).toBeTruthy();
    fireEvent.click(within(panel).getByRole('button', { name: '편집 닫기' }));
    fireEvent.click(within(panel).getByRole('button', { name: '계정 ID 지우기' }));
    expect((await within(panel).findAllByText(/휴지통/)).length).toBeGreaterThan(0);
  });

  test('쓰기 권한이 없으면 같은 패널을 읽기로 연다', async () => {
    canWrite = false;
    open();
    const panel = await screen.findByRole(
      'region',
      { name: 'TBL-0001 계정 테이블 카드' },
      { timeout: 5000 }, // 첫 그리기는 조회 둘(권한 · 테이블)을 기다림 — 전체 시험이 바쁠 때도 넉넉히
    );
    await waitFor(() => expect(within(panel).getByText(/보기 권한으로 엽니다/)).toBeTruthy());
    expect(within(panel).queryByRole('button', { name: '고치기' })).toBeNull();
    expect(within(panel).queryByRole('button', { name: '편집' })).toBeNull();
    expect(within(panel).queryByRole('button', { name: '＋ 컬럼' })).toBeNull();
    expect(within(panel).getByText('member_account')).toBeTruthy();
  });
});
