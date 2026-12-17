import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { AxiosAdapter } from 'axios';
import { createRoutesStub, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { client } from '../../../shared/api/client';
import { createQueryClient } from '../../../shared/api/query-client';
import type { ColumnRecord, RelationRecord, TableRecord } from '../model/data-design';
import { DataDesignOverview } from './data-design-overview';
import { ModelTab } from './model-tab';
import { TablesTab } from './tables-tab';

/** 테이블 — 주문 영역 16 · 계정 영역 2(물리 이름 있음) · 주제 영역 미정 1 */
const table = (id: string, subject: string, pname = ''): TableRecord => ({
  id,
  no: 'TBL-' + id,
  title: '테이블' + id,
  version: 1,
  state: '초안',
  field_values: {
    'tbl.lname': '테이블' + id,
    'tbl.type': '기본',
    'tbl.view': '둘 다',
    'tbl.subject': subject,
    ...(pname ? { 'tbl.pname': pname } : {}),
  },
});
const TABLES: TableRecord[] = [
  ...Array.from({ length: 16 }, (_, index) => table('o' + index, '주문')),
  table('a1', '계정', 'account'),
  table('a2', '계정', 'account_role'),
  table('x1', ''),
];
/** 컬럼 60 — 계정 테이블 a1에 59(한 쪽 50줄보다 많음) + 물리만 하나 */
const column = (id: string, order: number, view = '둘 다'): ColumnRecord => ({
  id,
  no: 'COL-' + id,
  title: '컬럼' + id,
  version: 1,
  state: '초안',
  field_values: {
    'col.table': 'a1',
    'col.order': order,
    'col.lname': '컬럼' + id,
    'col.pname': 'col_' + id,
    'col.ldomain': '이름',
    'col.ptype': 'text',
    'col.notnull': true,
    'col.pii': false,
    'col.enc': false,
    'col.view': view,
  } as ColumnRecord['field_values'],
});
const COLUMNS: ColumnRecord[] = [
  { ...column('c0', 1), key_role: 'PK' },
  ...Array.from({ length: 58 }, (_, index) => column('c' + (index + 1), index + 2)),
  column('p', 60, '물리만'),
];
const RELATIONS: RelationRecord[] = [
  {
    id: 'r1',
    no: 'TRL-1',
    title: '계정의 역할',
    version: 1,
    state: '초안',
    field_values: { 'trl.parent': 'a1', 'trl.child': 'a2', 'trl.card': '1:N' },
  } as RelationRecord,
];

const original = client.defaults.adapter;
const adapter: AxiosAdapter = async (config) => {
  const url = new URL(config.url ?? '', 'http://localhost');
  const params = {
    ...Object.fromEntries(url.searchParams),
    ...((config.params ?? {}) as Record<string, unknown>),
  };
  let data: unknown = { items: [], total: 0, page: 1, size: 25 };
  if (url.pathname.endsWith('/data-design/erd'))
    data = {
      tables: TABLES,
      relations: RELATIONS,
      columns: params.columns && params.columns !== '없음' ? COLUMNS : [],
    };
  else if (url.pathname.endsWith('/data-design/tables'))
    data = { items: TABLES.slice(0, 25), total: TABLES.length, page: 1, size: 50, gaps: {} };
  else if (url.pathname.endsWith('/data-design/integrity-rules'))
    // 규칙 4 — DB 제약 3 · 강제 위치 없음 1
    data = {
      items: [],
      total: params.where ? (params.where === 'DB 제약' ? 3 : 0) : 4,
      page: 1,
      size: 25,
      gaps: { '강제 위치 없음': 1 },
    };
  else if (url.pathname.endsWith('/me/permissions'))
    data = { actions: [], record_kind_actions: {} };
  return { status: 200, statusText: '', headers: {}, config, data };
};
beforeEach(() => {
  client.defaults.adapter = adapter;
});
afterEach(() => {
  client.defaults.adapter = original;
});

/** 주소의 질의를 보이는 탐침 — 단추가 주소 값을 어떻게 바꾸는지 본다 */
function Probe() {
  return <output aria-label="주소">{useLocation().search}</output>;
}
const open = (Screen: () => React.ReactElement, entry: string) => {
  const Stub = createRoutesStub([
    {
      path: '/',
      Component: () => (
        <>
          <Screen />
          <Probe />
        </>
      ),
    },
  ]);
  render(
    <QueryClientProvider client={createQueryClient()}>
      <Stub initialEntries={[entry]} />
    </QueryClientProvider>,
  );
};
const erd = (entry: string) => open(() => <ModelTab projectId="p1" />, entry);
const spec = (entry: string) => open(() => <TablesTab projectId="p1" />, entry);
const address = () =>
  decodeURIComponent(screen.getByRole('status', { name: '주소' }).textContent ?? '');
const pressed = (group: string) =>
  within(screen.getByRole('group', { name: group }))
    .getAllByRole('button')
    .filter((button) => button.getAttribute('aria-pressed') === 'true')
    .map((button) => button.textContent);

describe('[0048 5-7] ERD 보기 묶음 — 보기 · 데이터 모델 · 표시 수준', () => {
  test('보기 단추는 「ERD」 · 「관계 표」이고, 관계 표를 누르면 관계마다 한 줄', async () => {
    erd('/');
    const view = screen.getByRole('group', { name: '보기' });
    expect(
      within(view)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['ERD', '관계 표']);
    fireEvent.click(within(view).getByRole('button', { name: '관계 표' }));
    const rows = await screen.findByRole('table', { name: '관계 표' });
    expect(await within(rows).findByText('계정의 역할')).toBeTruthy();
    expect(address()).toContain('view=표');
  });

  test('[0048 5-13] 논리 모델 · 물리 모델을 따로 켜 셋을 오가고, 켜진 하나는 끌 수 없다', () => {
    erd('/');
    const group = '읽는 이름 — 논리 · 물리를 함께 켤 수 있음';
    expect(pressed(group)).toEqual(['논리']);
    fireEvent.click(screen.getByRole('button', { name: '물리' }));
    expect(pressed(group)).toEqual(['논리', '물리']);
    expect(address()).toContain('nm=둘다');
    fireEvent.click(screen.getByRole('button', { name: '논리' }));
    expect(pressed(group)).toEqual(['물리']);
    expect(address()).toContain('nm=물리');
    fireEvent.click(screen.getByRole('button', { name: '물리' }));
    expect(pressed(group)).toEqual(['물리']);
  });

  test('[0048 5-13] 옛 주소 nm=물리가 그대로 열린다', () => {
    erd('/?nm=물리');
    expect(pressed('읽는 이름 — 논리 · 물리를 함께 켤 수 있음')).toEqual(['물리']);
  });

  test('표시 수준 단추 넷과 「이름만」 풀이 — 주소 값은 옛 값 그대로', () => {
    erd('/');
    const group = screen.getByRole('group', { name: '자세함' });
    expect(
      within(group)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['영역', '이름만', '키', '전체']);
    const concept = within(group).getByRole('button', { name: '이름만' });
    expect(concept.getAttribute('title')).toBe('엔티티 · 테이블 이름과 관계만');
    fireEvent.click(concept);
    expect(address()).toContain('lv=이름만');
  });

  test('현행 · 목표 고름은 보이지 않는다(승인 판에 없음)', () => {
    erd('/');
    expect(screen.queryByText('목표 모델')).toBeNull();
  });

  test('[0048 7-8] 큰 주제 영역(16)을 열면 처음 표시 수준이 한 칸 낮고, 작은 영역은 키', async () => {
    erd('/?area=주문');
    // 영역 지도가 그려진 뒤(테이블 수를 안 뒤) 연다
    await screen.findByRole('button', { name: /^주문 — 테이블 16/ });
    fireEvent.click(screen.getByRole('button', { name: '연 영역을 ERD로 보기' }));
    expect(address()).toContain('lv=이름만');
  });

  test('[0048 7-8] 작은 영역은 처음 표시 수준이 키 · 주소에 수준이 있으면 그대로', async () => {
    erd('/?area=계정');
    await screen.findByRole('button', { name: /^계정 — 테이블 2/ });
    fireEvent.click(screen.getByRole('button', { name: '연 영역을 ERD로 보기' }));
    expect(address()).toContain('lv=키');
  });

  test('[0048 5-28] 보기 옵션 — 색 기준 · 관계 이름 · 허브 접기를 주소에 적는다', async () => {
    erd('/?area=계정&lv=키');
    fireEvent.click(await screen.findByRole('button', { name: /^보기 ▾/ }));
    const options = screen.getByRole('group', { name: '보기 옵션' });
    fireEvent.change(within(options).getByRole('combobox', { name: /색 기준/ }), {
      target: { value: '식별 · 비식별' },
    });
    expect(address()).toContain('color=식별+·+비식별');
    fireEvent.click(within(options).getByRole('checkbox', { name: '관계 이름 보이기' }));
    expect(address()).toContain('rname=1');
    const hub = within(options).getByRole('checkbox', { name: /허브 접기/ });
    expect(hub).toBeChecked();
    fireEvent.click(hub);
    expect(address()).toContain('hub=0');
  });

  test('[0048 5-28] 중심 보기 — 고른 테이블에서 열고 머리에 이웃 수, 끝내기로 풂', async () => {
    erd('/?area=계정&lv=이름만&sel=a1');
    fireEvent.click(await screen.findByRole('button', { name: '이 테이블 중심으로 보기' }));
    expect(address()).toContain('focus=a1');
    expect(await screen.findByText(/중심: .* · 이웃 1/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '중심 보기 끝내기 ×' }));
    expect(address()).not.toContain('focus=a1');
  });

  test('[0048 7-12] 규칙 걸림은 한 줄로 접혀 있고 누르면 규칙 목록을 펼친다', async () => {
    erd('/?area=계정&lv=키');
    const head = await screen.findByRole('button', { name: /설계 규칙/ });
    expect(head.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByText(/셀 수 없음/)).toBeNull();
    fireEvent.click(head);
    expect(head.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getAllByText(/셀 수 없음/).length).toBeGreaterThan(0);
  });

  test('[0048 7-12] 상자를 두 번 누르면 그 테이블을 고르고 그림 옆에 편집으로 연다', async () => {
    erd('/?area=계정&lv=이름만');
    const box = await screen.findByRole('button', { name: /^테이블a1 — / });
    fireEvent.doubleClick(box);
    expect(address()).toMatch(/sel=a1/);
    expect(address()).toMatch(/edit=a1/);
    expect(screen.queryByRole('complementary', { name: '고른 테이블' })).toBeNull();
  });

  test('[0048 7-8] 사람이 고른 수준이 주소에 있으면 큰 영역이어도 그대로', () => {
    erd('/?area=주문&lv=전체');
    expect(pressed('자세함')).toEqual(['전체']);
  });
});

describe('[0048 5-1] 테이블 정의서 — 대상 넷 · 둘 다', () => {
  test('대상은 테이블 · 컬럼 · 인덱스 · 제약 조건', () => {
    spec('/');
    const group = screen.getByRole('group', { name: '대상' });
    expect(
      within(group)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['테이블', '컬럼', '인덱스', '제약 조건']);
  });

  test('주제 영역은 거르기 줄의 고르기 하나 — 항목에 테이블 수, 왼쪽 목차 없음, 풀이 · 현황 링크', async () => {
    spec('/');
    const select = screen.getByLabelText('주제 영역');
    await waitFor(() => expect(within(select).getAllByRole('option').length).toBeGreaterThan(1));
    const options = within(select)
      .getAllByRole('option')
      .map((option) => option.textContent ?? '');
    // 「전체」 다음은 영역 이름 뒤에 그 영역의 테이블 수
    expect(options.slice(1).every((text) => /\s\d+$/.test(text))).toBe(true);
    expect(screen.queryByRole('navigation', { name: '주제 영역' })).toBeNull();
    expect(
      screen.getByRole('img', { name: /^풀이 — 주제 영역 = 테이블마다 적는 칸/ }),
    ).toBeTruthy();
    expect(screen.getByRole('link', { name: '영역 한눈에 ›' }).getAttribute('href')).toContain(
      '#dm-prog',
    );
  });

  test('테이블 대상은 기본 키(컬럼 이름) · 외래 키(자식인 관계 수) 열을 보인다', async () => {
    spec('/?view=물리');
    const grid = await screen.findByRole('table', { name: '테이블 표' });
    const headers = within(grid)
      .getAllByRole('columnheader')
      .map((cell) => cell.textContent);
    expect(headers).toContain('기본 키');
    expect(headers).toContain('외래 키');
    const row = (await within(grid).findByText('account')).closest('tr')!;
    expect(await within(row).findByText('col_c0')).toBeTruthy();
    const child = within(grid).getByText('account_role').closest('tr')!;
    // 기본 키 없음 · 관련 요구 없음, 외래 키 1(계정 → 계정 역할)
    expect(within(child).getAllByText('없음')).toHaveLength(2);
    expect(within(child).getByText('1')).toBeTruthy();
  });

  test('[0048 5-13] 「컬럼」 대상에서 둘 다면 왼쪽 논리 이름 · 도메인, 오른쪽 물리 이름 · 데이터 타입', async () => {
    spec('/?sub=컬럼&view=둘다');
    const grid = await screen.findByRole('table', { name: '컬럼 표' });
    const headers = within(grid)
      .getAllByRole('columnheader')
      .map((cell) => cell.textContent);
    expect(headers.slice(0, 6)).toEqual([
      '테이블',
      '키',
      '논리 이름',
      '논리 자료형(도메인)',
      '물리 이름',
      '물리 데이터 타입',
    ]);
  });

  test('[0048 5-13] 논리 모델이면 물리 쪽 열과 「물리만」 컬럼이 빠진다', async () => {
    spec('/?sub=컬럼');
    const grid = await screen.findByRole('table', { name: '컬럼 표' });
    const headers = within(grid)
      .getAllByRole('columnheader')
      .map((cell) => cell.textContent);
    expect(headers).not.toContain('물리 이름');
    expect(await screen.findByText('컬럼 59')).toBeTruthy();
  });

  test('「컬럼」 대상은 모든 컬럼을 쪽으로 나누고, 줄의 테이블을 누르면 그 테이블 상세', async () => {
    spec('/?sub=컬럼&view=둘다&page=2');
    expect(await screen.findByText('컬럼 60')).toBeTruthy();
    const grid = screen.getByRole('table', { name: '컬럼 표' });
    // 한 쪽 50줄 — 둘째 쪽에 남은 10줄(머리 줄 하나 더)
    expect(within(grid).getAllByRole('row')).toHaveLength(11);
    const link = within(grid).getAllByRole('link')[0];
    expect(link.getAttribute('href')).toBe('/projects/p1/design/data/tables/a1');
  });
});

describe('[0048 7-8] 데이터 설계 현황 — 분류를 드러냄', () => {
  test('주제 영역 표(엔티티 많은 순) · 허브 엔티티 · 컬럼이 많은 테이블 · 논리 ↔ 물리 표가 보인다', async () => {
    open(() => <DataDesignOverview projectId="p1" />, '/');
    const areas = await screen.findByRole('table', { name: '주제 영역 표' });
    await within(areas).findByRole('link', { name: '주문 — 그 영역의 관계 모델' });
    expect(within(areas).getAllByRole('row')[1].textContent).toContain('주문');
    expect(within(areas).getByRole('link', { name: '계정 — 그 영역의 관계 모델' })).toBeTruthy();
    const hub = screen.getByRole('table', { name: '허브 엔티티 표' });
    expect(await within(hub).findByText('테이블a1')).toBeTruthy();
    const big = screen.getByRole('table', { name: '컬럼이 많은 테이블 표' });
    expect(await within(big).findByText('60')).toBeTruthy(); // 둘 다 59 + 물리만 1
    const reflect = screen.getByRole('table', { name: '논리 ↔ 물리 표' });
    expect(await within(reflect).findByText('엔티티 → 테이블')).toBeTruthy();
  });

  test('주제 영역 미정 1 · 큰 주제 영역 1(주문 16)이 점검 목록에 걸린 수가 많은 차례로 보인다', async () => {
    open(() => <DataDesignOverview projectId="p1" />, '/');
    const todo = await screen.findByRole('list', { name: '점검 목록' });
    expect(await within(todo).findByText('주제 영역 미정')).toBeTruthy();
    expect(within(todo).getByText('큰 주제 영역')).toBeTruthy();
    expect(within(todo).getByText(/주문 16/)).toBeTruthy();
  });

  test('불변식 위치 · 엔티티 유형을 한 띠씩 — 칸 이름과 수를 목록으로 읽는다', async () => {
    open(() => <DataDesignOverview projectId="p1" />, '/');
    const types = await screen.findByRole('list', { name: '엔티티 유형' });
    expect(within(types).getAllByRole('listitem').length).toBeGreaterThan(0);
    const places = await screen.findByRole('list', { name: '불변식을 어디서 지키나' });
    expect(within(places).getByText(/DB 제약$/).textContent).toBe('DB 제약 3');
    expect(within(places).getByText(/강제 위치 없음/).textContent).toBe('강제 위치 없음 1');
  });
});
