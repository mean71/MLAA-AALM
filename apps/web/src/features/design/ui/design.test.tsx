import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { AxiosError, type AxiosAdapter } from 'axios';
import { createRoutesStub } from 'react-router';
import { afterEach, beforeEach, expect, test } from 'vitest';

import { client } from '../../../shared/api/client';
import { createQueryClient } from '../../../shared/api/query-client';
import { ThemeProvider } from '../../../shared/theme/theme-provider';
import type { DrawingModel } from '../drawing/model/drawing';
import { ScreenDrawing } from '../drawing/ui/screen-drawing';
import { ScreenDesignPage } from './screen-design-page';
import { ScreenListPage } from './screen-list-page';

const ME = '00000000-0000-4000-8000-000000000001';
const MODEL: DrawingModel = {
  head: {
    screen_record_id: ME,
    design_record_id: '00000000-0000-4000-8000-000000000009',
    no: 'SCR-0002',
    title: '요구 목록',
    ext_no: 'PG-REQ-01',
    page_kind: '목록',
    purpose: '요구를 찾아 고른다',
    tabs: [],
  },
  areas: [
    { source_screen_id: ME, no: '1', name: '머리', layout: { place: '위' } },
    { source_screen_id: ME, no: '4', name: '목록', layout: null },
  ],
  items: [
    {
      source_screen_id: ME,
      no: '2',
      name: '제목',
      kind: '표시',
      parent: '1',
      ui_type: '화면 제목',
    },
    { source_screen_id: ME, no: '3', name: '새 요구', kind: '버튼', parent: '1', ui_type: '버튼' },
    {
      source_screen_id: ME,
      no: '5',
      name: '분류 목차',
      kind: '입력',
      parent: '4',
      ui_type: '체크박스',
      expr: '아이콘과 글자',
    },
  ],
  basis: { design_version: 3, state: '초안' },
};

const DESIGN = '00000000-0000-4000-8000-000000000009';
/** 화면 설계서 기록의 값 묶음 — 시험마다 바꿔 끼운다 */
let designValues: Record<string, unknown> = {};
const LINES = {
  sca_lines: [
    {
      line_id: 2,
      'sca.no': '2',
      'sca.trigger': '열림',
      'sca.process': '첫 쪽을 읽는다',
    },
    {
      line_id: 1,
      'sca.no': '1',
      'sca.item': '3',
      'sca.trigger': '누름',
      'sca.cond': '쓰기 권한이 있을 때',
      'sca.process': '요구 쓰기 화면을 연다',
      'sca.message': '저장했습니다',
      'sca.on_fail': '적던 값을 남긴다',
    },
  ],
  scv_lines: [
    { line_id: 1, 'scv.no': '1', 'scv.item': '5', 'scv.rule': '하나 이상 고른다' },
    {
      line_id: 2,
      'scv.no': '2',
      'scv.item': '9',
      'scv.rule': '200자까지',
      'scv.message': '너무 깁니다',
    },
  ],
  scs_lines: [
    {
      line_id: 1,
      'scs.state': '빈',
      'scs.text': '요구가 아직 없습니다',
      'scs.next': '요구 만들기',
    },
    { line_id: 2, 'scs.state': '오류', 'scs.text': '불러오지 못했습니다 — 다시 시도' },
    { line_id: 3, 'scs.state': '보관됨' },
  ],
  scp_lines: [
    { line_id: 1, 'scp.role': '보기 권한만', 'scp.target': '전부 / 읽기' },
    { line_id: 2, 'scp.role': '쓰기 권한', 'scp.target': '요구 만들기', 'scp.allowed': true },
    { line_id: 3, 'scp.role': '손님', 'scp.target': '요구 만들기', 'scp.allowed': false },
  ],
};

const originalAdapter = client.defaults.adapter;
let calls: string[] = [];
let queries: string[] = [];
let sent: Array<{ method: string; path: string; body: Record<string, unknown> }> = [];
let actions: string[] = [];
let noDesign = false;
/** 저장 뒤 다시 읽기를 붙잡아 둔다 */
let holdModel = false;
const adapter: AxiosAdapter = (config) => {
  if (holdModel && config.method === 'get' && (config.url ?? '').includes('/drawing-model'))
    return new Promise(() => undefined);
  const path = (config.url ?? '').split('?')[0];
  calls.push(path);
  let data: unknown = {};
  if (config.method !== 'get') {
    sent.push({ method: config.method ?? '', path, body: JSON.parse(String(config.data ?? '{}')) });
    data = { id: DESIGN, version: 2 };
  } else if (path.endsWith('/me/permissions'))
    data = { actions, record_kind_actions: { 화면: 'P-SCREEN-DESIGN-WRITE' } };
  else if (noDesign && path.endsWith('/drawing-model'))
    return Promise.reject(
      new AxiosError(
        '없음',
        '404',
        config,
        {},
        {
          data: { detail: '이 화면의 화면 설계서가 아직 없습니다' },
          status: 404,
          statusText: '',
          headers: {},
          config,
        },
      ),
    );
  else if (noDesign && path.endsWith('/records/' + ME))
    data = {
      id: ME,
      kind: '화면',
      no: 'SCR-0002',
      title: '요구 목록',
      version: 1,
      state: '초안',
      field_values: { 'scr.ext_no': 'PG-REQ-01' },
    };
  else if (path.endsWith('/drawing-model')) data = MODEL;
  else if (path.endsWith('/records/' + DESIGN))
    data = { id: DESIGN, version: 1, title: '요구 목록 화면 설계', field_values: designValues };
  else if (path.endsWith('/screens')) {
    queries.push(decodeURIComponent(config.url ?? '') + ' ' + JSON.stringify(config.params ?? {}));
    data = {
      items: [
        {
          id: ME,
          no: 'SCR-0002',
          title: '요구 목록',
          ext_no: 'PG-REQ-01',
          page_kind: '목록',
          parent: { id: 'p0', no: 'SCR-0001', title: '요구', ext_no: 'PG-REQ-00' },
          state: '초안',
          version: 1,
          changed_at: '2026-12-08T01:00:00Z',
          design_record_id: null,
        },
      ],
      total: 1,
      page: 1,
      size: 50,
    };
  }
  return Promise.resolve({ data, status: 200, statusText: '', headers: {}, config });
};

beforeEach(() => {
  calls = [];
  queries = [];
  designValues = {};
  sent = [];
  actions = [];
  noDesign = false;
  holdModel = false;
  client.defaults.adapter = adapter;
});
afterEach(() => {
  client.defaults.adapter = originalAdapter;
});

function show(path: string) {
  const Stub = createRoutesStub([
    {
      path: '/projects/p1/design/screens',
      Component: () => <ScreenListPage projectId="p1" />,
    },
    {
      path: '/projects/p1/design/screens/:id',
      Component: () => <ScreenDesignPage projectId="p1" screenId={ME} />,
    },
  ]);
  return render(
    <ThemeProvider>
      <QueryClientProvider client={createQueryClient()}>
        <Stub initialEntries={[path]} />
      </QueryClientProvider>
    </ThemeProvider>,
  );
}

test('그림은 이미지 하나로 읽히고 대체 글에 화면 · 폭 · 비율 · 수가 있다 — 번호 원은 읽히지 않는다', () => {
  render(
    <ScreenDrawing
      model={MODEL}
      showNumbers
      highlight={null}
      onNumber={() => undefined}
      theme="light"
    />,
  );
  const picture = screen.getByRole('img');
  expect(picture.getAttribute('aria-label')).toMatch(
    /^화면 그림 — PG-REQ-01 요구 목록 · PC \d+px(를 \d+%로 줄여 봄| 실제 크기) · 구성요소 3\(그린 것 \d · 뼈대 \d · 그릴 수 없음 1\)$/,
  );
  expect(screen.getByText(/그릴 수 없는 구성요소 1$/, { selector: 'span' })).toBeTruthy();
  const band = screen.getByText('그릴 수 없는 구성요소 1', { selector: 'p' }).parentElement!;
  expect(within(band).getByText(/대응표에 없는 짝: 체크박스 · 아이콘과 글자/)).toBeTruthy();
  for (const circle of picture.querySelectorAll('span[aria-hidden="true"]'))
    expect(circle.getAttribute('tabindex')).toBeNull();
  expect(screen.getByText(/화면 설계 v3 · 대응표 판 1 · 토큰 판 3 · 밝은 테마/)).toBeTruthy();
});

test('폭에 맞춤 · 실제 크기를 고를 수 있고, 뼈대로 그린 구성요소를 까닭과 함께 목록으로 본다', () => {
  const picked: string[] = [];
  render(
    <ScreenDrawing
      model={MODEL}
      showNumbers
      highlight={null}
      onNumber={(no) => picked.push(no)}
      theme="light"
    />,
  );
  const fit = screen.getByRole('button', { name: '폭에 맞춤' });
  const actual = screen.getByRole('button', { name: '실제 크기' });
  expect(fit.getAttribute('aria-pressed')).toBe('true');
  fireEvent.click(actual);
  expect(actual.getAttribute('aria-pressed')).toBe('true');
  expect(screen.getByRole('img').getAttribute('aria-label')).toMatch(/ 실제 크기 · /);
  const list = screen.getByText('뼈대로 그린 구성요소 1').closest('details')!;
  fireEvent.click(within(list).getByRole('button', { name: '2 제목' }));
  expect(picked).toEqual(['2']);
  expect(
    within(list).getByText(/화면 제목 · 글자의 공용 스타일이 아직 없어 뼈대로 그림/),
  ).toBeTruthy();
});

test('번호 보이기를 끄면 번호 원이 없다', () => {
  const { container } = render(
    <ScreenDrawing
      model={MODEL}
      showNumbers={false}
      highlight={null}
      onNumber={() => undefined}
      theme="dark"
    />,
  );
  expect(container.querySelectorAll('.rounded-full.bg-tone-danger-fg')).toHaveLength(0);
  expect(screen.getByText(/어두운 테마/)).toBeTruthy();
});

test('화면 상세 — 제목 · 상태 · 구성요소 표, 줄에서 Enter면 그림의 번호를 강조하고 Esc로 푼다', async () => {
  show('/projects/p1/design/screens/' + ME);
  const heading = await screen.findByRole('heading', { level: 1, name: 'PG-REQ-01 요구 목록' });
  expect(heading).toBeTruthy();
  expect(document.title).toBe('PG-REQ-01 요구 목록');
  expect(screen.getByText('초안')).toBeTruthy();
  expect(screen.getByRole('tab', { name: '본문' })).toBeTruthy();
  expect(screen.getByText('요구를 찾아 고른다')).toBeTruthy();
  const table = screen.getByRole('table', { name: /^구성요소 표/ });
  const row = within(table).getByText('새 요구').closest('tr')!;
  row.focus();
  fireEvent.keyDown(row, { key: 'Enter' });
  expect(row.getAttribute('aria-selected')).toBe('true');
  expect(document.querySelector('[data-drawing-no="3"]')!.className).toContain('ring-2');
  expect(screen.getByText('구성요소 3을 그림에서 강조함').getAttribute('role')).toBe('status');
  fireEvent.keyDown(row, { key: 'Escape' });
  expect(row.getAttribute('aria-selected')).toBe('false');
  expect(calls.filter((c) => c.endsWith('/drawing-model'))).toHaveLength(1);
});

test('화면 상세의 탭 셋 — 추적 링크는 화면 기록의 링크를, 이력은 화면 설계서와 화면 머리의 이력을 읽는다', async () => {
  show('/projects/p1/design/screens/' + ME);
  await screen.findByRole('heading', { level: 1, name: 'PG-REQ-01 요구 목록' });
  expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual([
    '본문',
    '추적 링크',
    '이력',
  ]);
  fireEvent.click(screen.getByRole('tab', { name: '추적 링크' }));
  await waitFor(() => expect(calls).toContain(`/api/v1/records/${ME}/trace-links`));
  expect(document.querySelector('[data-screen-id="PG-DSN-12-T2"]')).toBeTruthy();
  expect(screen.queryByRole('table', { name: /^구성요소 표/ })).toBeNull();
  fireEvent.click(screen.getByRole('tab', { name: '이력' }));
  await waitFor(() => expect(calls).toContain(`/api/v1/records/${DESIGN}/versions`));
  const design = screen.getByRole('button', { name: '화면 설계(본문의 줄)' });
  expect(design.getAttribute('aria-pressed')).toBe('true');
  fireEvent.click(screen.getByRole('button', { name: '화면 이름 · 의도' }));
  await waitFor(() => expect(calls).toContain(`/api/v1/records/${ME}/versions`));
  expect(
    screen.getByRole('button', { name: '화면 이름 · 의도' }).getAttribute('aria-pressed'),
  ).toBe('true');
  fireEvent.click(screen.getByRole('tab', { name: '본문' }));
  expect(await screen.findByRole('table', { name: /^구성요소 표/ })).toBeTruthy();
});

test('화면 상세 머리 — 볼 버전은 화면 설계서의 판을 보이고, 지난 판을 고르면 이력 탭으로 간다', async () => {
  show('/projects/p1/design/screens/' + ME);
  const version = await screen.findByRole('combobox', { name: '볼 버전' });
  expect(version.getAttribute('data-design-id')).toBe('PG-DSN-12:ver');
  expect((version as HTMLSelectElement).value).toBe('1');
  // 승인 권한이 없으면 [승인]이 없다
  expect(screen.queryByRole('button', { name: '승인' })).toBeNull();
});

test('화면 상세 머리 — 승인 권한이 있고 화면 설계서가 아직 승인되지 않았으면 [승인]이 보인다', async () => {
  actions = ['P-BASELINE-CHANGE'];
  show('/projects/p1/design/screens/' + ME);
  const approve = await screen.findByRole('button', { name: '승인' });
  expect(approve.getAttribute('data-design-id')).toBe('PG-DSN-12:b-ap');
});

test('그릴 수 없는 까닭 띠의 구성요소를 누르면 표의 그 줄로 간다', async () => {
  show('/projects/p1/design/screens/' + ME);
  await screen.findByRole('table', { name: /^구성요소 표/ });
  fireEvent.click(within(band()).getByRole('button', { name: '5 분류 목차' }));
  const row = document.querySelector('tr[data-row-no="5"]')!;
  expect(document.activeElement).toBe(row);
  expect(row.getAttribute('aria-selected')).toBe('true');
});

/** 그림 아래 「그릴 수 없는 구성요소」 띠 */
function band() {
  return screen.getByText('그릴 수 없는 구성요소 1', { selector: 'p' }).parentElement!;
}

function cells(table: HTMLElement): string[][] {
  return within(table)
    .getAllByRole('row')
    .slice(1)
    .map((row) =>
      within(row)
        .getAllByRole('cell')
        // 좁은 폭 카드에서만 보이는 칸 이름은 뺀다
        .map((cell) =>
          [...cell.childNodes]
            .filter(
              (node) => !(node instanceof HTMLElement && node.className.includes('tablet:hidden')),
            )
            .map((node) => node.textContent)
            .join(''),
        ),
    );
}

test('본문의 읽기 표 넷 — 동작 · 검증과 문구 · 상태 · 권한별 차이를 설계서의 줄에서 읽고, 적지 않은 칸은 그 뜻의 글로 보인다', async () => {
  designValues = LINES;
  show('/projects/p1/design/screens/' + ME);
  const actions = await screen.findByRole('table', { name: '동작 표' });
  await within(actions).findByText('누름');
  // 그림 자료와 따로 한 번만 읽는다
  expect(calls.filter((c) => c.endsWith('/records/' + DESIGN))).toHaveLength(1);
  expect(
    within(actions)
      .getAllByRole('columnheader')
      .map((th) => th.textContent),
  ).toEqual(['구성요소', '계기', '조건', '결과', '실패했을 때']);
  // 동작 번호 차례 · 구성요소가 없는 동작은 화면의 동작 · 빈 조건은 「늘」 · 빈 실패 처리는 「미정」
  expect(cells(actions)).toEqual([
    [
      '3 새 요구',
      '누름',
      '쓰기 권한이 있을 때',
      '요구 쓰기 화면을 연다 「저장했습니다」',
      '적던 값을 남긴다',
    ],
    ['화면', '열림', '늘', '첫 쪽을 읽는다', '미정'],
  ]);
  expect(screen.getByRole('heading', { level: 2, name: '동작 2' })).toBeTruthy();

  const validations = screen.getByRole('table', { name: '검증과 문구 표' });
  expect(
    within(validations)
      .getAllByRole('columnheader')
      .map((th) => th.textContent),
  ).toEqual(['구성요소', '규칙', '실패 문구']);
  // 구성요소 표에 없는 번호는 번호만(누를 수 없음)
  expect(cells(validations)).toEqual([
    ['5 분류 목차', '하나 이상 고른다', '적지 않음'],
    ['9', '200자까지', '너무 깁니다'],
  ]);
  expect(within(validations).queryByRole('button', { name: /^9/ })).toBeNull();

  // 상태 — 네 상태 먼저(없는 상태는 「적지 않음」), 그 밖의 상태는 뒤에
  const states = screen.getByRole('table', { name: '상태 표' });
  expect(
    within(states)
      .getAllByRole('columnheader')
      .map((th) => th.textContent),
  ).toEqual(['상태', '보일 문구', '다음 행동']);
  expect(cells(states)).toEqual([
    ['빈', '요구가 아직 없습니다', '요구 만들기'],
    ['불러오는 중', '적지 않음', ''],
    ['오류', '불러오지 못했습니다 — 다시 시도', '문구에 들어 있음'],
    ['권한 없음', '적지 않음', ''],
    ['보관됨', '공통 기본 문구', '문구에 들어 있음'],
  ]);
  expect(screen.getByRole('heading', { level: 2, name: '상태 3' })).toBeTruthy();

  const roles = screen.getByRole('table', { name: '권한별 차이 표' });
  expect(
    within(roles)
      .getAllByRole('columnheader')
      .map((th) => th.textContent),
  ).toEqual(['누가', '보이는 것 / 할 수 있는 것', '허용']);
  expect(cells(roles)).toEqual([
    ['보기 권한만', '전부 / 읽기', '미정'],
    ['쓰기 권한', '요구 만들기', '예'],
    ['손님', '요구 만들기', '아니오'],
  ]);

  // 표의 차례 — 구성요소 표 아래로 동작 · 검증과 문구 · 상태 · 권한별 차이
  expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
    '화면 그림',
    '구성요소 3',
    '동작 2',
    '검증과 문구 2',
    '상태 3',
    '권한별 차이 3',
  ]);
});

test('동작 · 검증 줄의 구성요소를 누르면 그림의 그 번호가 강조되고 구성요소 표의 그 줄로 간다', async () => {
  designValues = LINES;
  show('/projects/p1/design/screens/' + ME);
  const actions = await screen.findByRole('table', { name: '동작 표' });
  fireEvent.click(await within(actions).findByRole('button', { name: '3 새 요구' }));
  const row = document.querySelector('tr[data-row-no="3"]')!;
  expect(document.activeElement).toBe(row);
  expect(row.getAttribute('aria-selected')).toBe('true');
  expect(document.querySelector('[data-drawing-no="3"]')!.className).toContain('ring-2');
  fireEvent.keyDown(row, { key: 'Escape' });
  expect(row.getAttribute('aria-selected')).toBe('false');
  fireEvent.click(
    within(screen.getByRole('table', { name: '검증과 문구 표' })).getByRole('button', {
      name: '5 분류 목차',
    }),
  );
  expect(document.activeElement).toBe(document.querySelector('tr[data-row-no="5"]'));
});

test('줄이 없는 표는 머리를 남기고 빈 글 한 줄을 보인다', async () => {
  show('/projects/p1/design/screens/' + ME);
  expect(await screen.findByText('적힌 동작 없음')).toBeTruthy();
  expect(screen.getByText('적힌 검증 없음')).toBeTruthy();
  expect(screen.getByText('적힌 상태 문구 없음')).toBeTruthy();
  expect(screen.getByText('적힌 차이 없음')).toBeTruthy();
  for (const name of ['동작 표', '검증과 문구 표', '상태 표', '권한별 차이 표'])
    expect(
      within(screen.getByRole('table', { name })).getAllByRole('columnheader').length,
    ).toBeGreaterThan(2);
  expect(screen.getByRole('heading', { level: 2, name: '동작 0' })).toBeTruthy();
});

test('줄이 쉰을 넘는 표는 쪽을 나눈다', async () => {
  designValues = {
    sca_lines: Array.from({ length: 53 }, (_, i) => ({
      line_id: i + 1,
      'sca.no': String(i + 1),
      'sca.trigger': `계기 ${i + 1}`,
    })),
  };
  show('/projects/p1/design/screens/' + ME);
  const actions = await screen.findByRole('table', { name: '동작 표' });
  await within(actions).findByText('계기 1');
  expect(within(actions).getAllByRole('row')).toHaveLength(51);
  expect(within(actions).queryByText('계기 51')).toBeNull();
  expect(screen.getByText(/53건 가운데\s*1–50/)).toBeTruthy();
});

test('화면 목록 — 화면 번호 · 이름 링크 · 종류 · 부모 · 상태 · 화면 설계서 유무, 종류 · 상태 · 설계서 없음으로 서버에서 거른다', async () => {
  show('/projects/p1/design/screens');
  const link = await screen.findByRole('link', { name: '요구 목록' });
  expect(link.getAttribute('href')).toBe('/projects/p1/design/screens/' + ME);
  expect(screen.getByText('PG-REQ-01')).toBeTruthy();
  expect(screen.getByText('PG-REQ-00 요구')).toBeTruthy();
  expect(screen.getByRole('heading', { name: /화면 설계/ })).toBeTruthy();
  expect(calls).toContain('/api/v1/projects/p1/screens');
  fireEvent.change(screen.getByLabelText('종류'), { target: { value: '목록' } });
  fireEvent.change(screen.getByLabelText('상태'), { target: { value: '승인' } });
  fireEvent.click(screen.getByLabelText('화면 설계서 없는 화면만'));
  await waitFor(() => {
    const last = queries.at(-1) ?? '';
    expect(last).toMatch(/page_kind\W+목록/);
    expect(last).toMatch(/state\W+승인/);
    expect(last).toMatch(/only\W+화면 설계서 없음/);
  });
});

test('화면 설계서가 아직 없는 화면도 열려 첫 구성요소를 더할 수 있다', async () => {
  actions = ['P-SCREEN-DESIGN-WRITE'];
  noDesign = true;
  show('/projects/p1/design/screens/' + ME);
  expect(
    await screen.findByRole('heading', { level: 1, name: 'PG-REQ-01 요구 목록' }),
  ).toBeInTheDocument();
  expect(screen.getAllByText(/구성요소가 아직 없습니다/).length).toBeGreaterThan(0);
  fireEvent.click(await screen.findByRole('button', { name: '편집' }));
  fireEvent.click(await screen.findByRole('button', { name: '구성요소 더하기' }));
  expect(await screen.findByRole('complementary', { name: '구성요소 더하기' })).toBeInTheDocument();
});

test('쓰기 권한이 없으면 만들기 · 편집 단추가 없다', async () => {
  show('/projects/p1/design/screens/' + ME);
  expect(await screen.findByRole('table', { name: '상태 표' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '편집' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '구성요소 더하기' })).not.toBeInTheDocument();
});

test('[편집]을 켜면 구성요소를 지울 때 함께 지울 동작 · 검증을 보이고 한 번에 저장한다', async () => {
  actions = ['P-SCREEN-DESIGN-WRITE'];
  designValues = {
    'sds.screen': ME,
    sci_lines: [
      { line_id: 1, 'sci.no': '1', 'sci.name': '머리', 'sci.kind': '영역' },
      { line_id: 2, 'sci.no': '3', 'sci.name': '새 요구', 'sci.kind': '버튼', 'sci.parent': '1' },
    ],
    sca_lines: [{ line_id: 3, 'sca.no': '1', 'sca.item': '3', 'sca.trigger': '누름' }],
    scv_lines: [],
  };
  show('/projects/p1/design/screens/' + ME);
  fireEvent.click(await screen.findByRole('button', { name: '편집' }));
  fireEvent.click(await screen.findByRole('button', { name: '구성요소 3 삭제' }));
  const confirm = screen.getByRole('group', { name: '삭제 확인' });
  expect(confirm).toHaveTextContent('함께 지울 것: 동작 1 · 검증 0');
  holdModel = true;
  fireEvent.click(within(confirm).getByRole('button', { name: '삭제' }));
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]!.method).toBe('put');
  const values = sent[0]!.body.field_values as Record<string, unknown[]>;
  expect(values.sci_lines).toHaveLength(1);
  expect(values.sca_lines).toHaveLength(0);
  expect(sent[0]!.body.base_version).toBe(1);
  // 다시 읽는 동안에는 편집을 열 수 없다
  expect(screen.queryByRole('button', { name: '구성요소 더하기' })).not.toBeInTheDocument();
});

test('동작 더하기 — 처리를 적으면 실패했을 때도 있어야 저장한다', async () => {
  actions = ['P-SCREEN-DESIGN-WRITE'];
  show('/projects/p1/design/screens/' + ME);
  fireEvent.click(await screen.findByRole('button', { name: '편집' }));
  fireEvent.click(await screen.findByRole('button', { name: '동작 더하기' }));
  const panel = await screen.findByRole('complementary', { name: '동작 더하기' });
  fireEvent.change(within(panel).getByLabelText('처리'), {
    target: { value: '목록을 다시 읽는다' },
  });
  fireEvent.click(within(panel).getByRole('button', { name: '저장' }));
  expect(await within(panel).findByText(/사용자가 무엇을 보는지/)).toBeInTheDocument();
  expect(sent).toHaveLength(0);
});
