import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { AxiosAdapter } from 'axios';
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

const originalAdapter = client.defaults.adapter;
let calls: string[] = [];
let queries: string[] = [];
const adapter: AxiosAdapter = (config) => {
  const path = (config.url ?? '').split('?')[0];
  calls.push(path);
  let data: unknown = {};
  if (path.endsWith('/drawing-model')) data = MODEL;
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
  const table = screen.getByRole('table');
  const row = within(table).getByText('새 요구').closest('tr')!;
  row.focus();
  fireEvent.keyDown(row, { key: 'Enter' });
  expect(row.getAttribute('aria-selected')).toBe('true');
  expect(document.querySelector('[data-drawing-no="3"]')!.className).toContain('ring-2');
  expect(screen.getByRole('status').textContent).toContain('구성요소 3');
  fireEvent.keyDown(row, { key: 'Escape' });
  expect(row.getAttribute('aria-selected')).toBe('false');
  expect(calls.filter((c) => c.endsWith('/drawing-model'))).toHaveLength(1);
});

test('그릴 수 없는 까닭 띠의 구성요소를 누르면 표의 그 줄로 간다', async () => {
  show('/projects/p1/design/screens/' + ME);
  await screen.findByRole('table');
  fireEvent.click(screen.getByRole('button', { name: '5 분류 목차' }));
  const row = document.querySelector('tr[data-row-no="5"]')!;
  expect(document.activeElement).toBe(row);
  expect(row.getAttribute('aria-selected')).toBe('true');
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
