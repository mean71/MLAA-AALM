import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { AxiosError, AxiosHeaders, type AxiosAdapter } from 'axios';
import { createRoutesStub } from 'react-router';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { client } from '../../../shared/api/client';
import type { DocumentView } from '../../../shared/api/generated/types.gen';
import { createQueryClient } from '../../../shared/api/query-client';
import { RequirementsDocumentPage } from './requirements-document-page';

const originalAdapter = client.defaults.adapter;
let calls: Array<{ method: string; path: string; section?: string; cursor?: string }> = [];
let failure = 0;
let nextFailure = false;
let review = false;
const source = { record_id: 'r1', kind: '요구', no: 'REQ-0001', version: 3, approved: true };
function view(): DocumentView {
  return {
    form: '요구사항 정의서',
    form_name: '요구사항 정의서',
    project_name: '예약 서비스',
    generated_at: '2026-11-28T00:00:00Z',
    review_copy: review,
    sections: [
      {
        id: 'functional',
        title: '기능 요구사항',
        kind: '표',
        columns: [
          { key: 'name', title: '요구사항명' },
          { key: 'updated_at', title: '마지막 갱신' },
          { key: 'criteria', title: '수용 기준 수' },
        ],
        rows: [
          {
            cells: {
              name: '승인된 제목',
              updated_at: '2026-12-02T08:03:29.083644Z',
              criteria: '5',
            },
            sources: { name: [{ ...source, approved: !review }] },
          },
        ],
        next_cursor: 'next-1',
      },
      {
        id: 'background',
        title: '배경',
        kind: '글',
        text: '<img src=x onerror=alert(1)>',
        text_sources: [source],
      },
    ],
  };
}
const adapter: AxiosAdapter = (config) => {
  const path = decodeURIComponent((config.url ?? '').split('?')[0]);
  const query = new URL(config.url ?? '', 'http://localhost').searchParams;
  calls.push({
    method: config.method ?? '',
    path,
    section: query.get('section') ?? undefined,
    cursor: query.get('cursor') ?? undefined,
  });
  const code = failure || (query.get('cursor') && nextFailure ? 422 : 0);
  if (code)
    return Promise.reject(
      new AxiosError('조회 실패', 'ERR_BAD_REQUEST', config, null, {
        config,
        status: code,
        statusText: '',
        headers: new AxiosHeaders(),
        data: { code: code === 403 ? 'action_not_permitted' : 'not_visible' },
      }),
    );
  if (path === '/api/v1/projects/p1/export')
    return Promise.resolve({
      config,
      status: 200,
      statusText: '',
      headers: {},
      data: '{"format_version":1}',
    });
  if (path !== '/api/v1/projects/p1/documents/요구사항 정의서')
    return Promise.reject(new Error('모르는 호출 ' + path));
  const data: DocumentView = query.get('cursor')
    ? {
        ...view(),
        sections: [
          {
            id: 'functional',
            title: '기능 요구사항',
            kind: '표',
            columns: [{ key: 'name', title: '요구사항명' }],
            rows: [{ cells: { name: '다음 요구' }, sources: { name: [source] } }],
          },
        ],
      }
    : view();
  return Promise.resolve({ config, status: 200, statusText: '', headers: {}, data });
};
beforeEach(() => {
  calls = [];
  failure = 0;
  nextFailure = false;
  review = false;
  client.defaults.adapter = adapter;
});
afterEach(() => {
  client.defaults.adapter = originalAdapter;
});
function renderPage() {
  const Stub = createRoutesStub([
    { path: '/', Component: () => <RequirementsDocumentPage projectId="p1" /> },
  ]);
  render(
    <QueryClientProvider client={createQueryClient()}>
      <Stub />
    </QueryClientProvider>,
  );
}

test('문서가 받은 승인본 버전과 제목을 그대로 읽고 지금 기록으로 바꾸지 않는다', async () => {
  renderPage();
  const article = await screen.findByRole('article', { name: '요구사항 정의서' });
  expect(within(article).getByText('승인된 제목')).toBeInTheDocument();
  expect(within(article).getAllByText(/REQ-0001 · 버전 3/)).toHaveLength(2);
  expect(within(article).getByText('검토본 — 확정 아님')).toBeInTheDocument();
  expect(within(article).queryByText('승인 전 원천 포함')).not.toBeInTheDocument();
  expect(within(article).getByText('<img src=x onerror=alert(1)>')).toBeInTheDocument();
  expect(article.querySelector('img')).toBeNull();
  expect(calls.every((call) => call.method === 'get' && call.path.includes('/documents/'))).toBe(
    true,
  );
  expect(screen.queryByRole('button', { name: '저장' })).toBeNull();
});

test('종이 표 — 시각은 날짜만(한 줄), 원천 줄은 종이에 찍지 않고 읽어 주기에만, 머리는 낱말 단위로 꺾는다', async () => {
  renderPage();
  const article = await screen.findByRole('article', { name: '요구사항 정의서' });
  const table = within(article).getByRole('table', { name: '기능 요구사항' });
  expect(within(table).queryByText(/2026-12-02T/)).toBeNull();
  expect(
    within(table).getByText(
      // 열이 많은 정의서 표는 날짜만 — 날짜와 시각이 두 줄로 꺾이지 않게
      new Date('2026-12-02T08:03:29.083644Z').toLocaleDateString('ko-KR', { dateStyle: 'short' }),
    ),
  ).toBeInTheDocument();
  const sources = within(table).getByRole('list', { name: '원천 버전' });
  expect(sources).toHaveClass('sr-only', 'print:hidden');
  expect(within(table).getByRole('columnheader', { name: '수용 기준 수' })).toHaveClass(
    'break-keep',
    'text-center',
  );
});

test('승인 전 원천이 포함되면 문서 머리와 원천에 함께 표시한다', async () => {
  review = true;
  renderPage();
  expect(await screen.findByText('승인 전 원천 포함')).toBeInTheDocument();
  expect(screen.getByText(/REQ-0001 · 버전 3 · 승인 전/)).toBeInTheDocument();
});

test('긴 표의 다음 줄만 같은 절과 커서로 더 읽고 앞의 줄과 다른 절을 남긴다', async () => {
  renderPage();
  fireEvent.click(await screen.findByRole('button', { name: '다음 줄 더 보기' }));
  expect(await screen.findByText('다음 요구')).toBeInTheDocument();
  expect(screen.getByText('승인된 제목')).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: '배경' })).toBeInTheDocument();
  expect(calls.at(-1)).toMatchObject({ section: 'functional', cursor: 'next-1' });
  expect(screen.queryByRole('button', { name: '다음 줄 더 보기' })).toBeNull();
});

test('다음 절 조회가 실패해도 앞의 내용을 남기고 같은 커서로 다시 시도한다', async () => {
  nextFailure = true;
  renderPage();
  fireEvent.click(await screen.findByRole('button', { name: '다음 줄 더 보기' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('앞의 내용은 그대로');
  expect(screen.getByText('승인된 제목')).toBeInTheDocument();
  nextFailure = false;
  fireEvent.click(screen.getByRole('button', { name: '다음 줄 더 보기' }));
  await waitFor(() => expect(screen.getByText('다음 요구')).toBeInTheDocument());
});

test.each([403, 404])('문서를 %i로 거부하면 없음 화면으로 보인다', async (code) => {
  failure = code;
  renderPage();
  expect(await screen.findByRole('heading', { name: '찾는 화면이 없습니다' })).toBeInTheDocument();
});

test('종이에 제 · 개정 이력 · 머리 칸 · 승인란을 두고, 종이 밖에 문서 도구와 발행 준비를 둔다', async () => {
  renderPage();
  const article = await screen.findByRole('article', { name: '요구사항 정의서' });
  expect(within(article).getByRole('table', { name: '제 · 개정 이력' })).toHaveTextContent(
    '확정본이 아직 없습니다',
  );
  expect(within(article).getByRole('table', { name: '머리 칸' })).toHaveTextContent('예약 서비스');
  expect(within(article).getByRole('table', { name: '승인란' })).toBeInTheDocument();
  const tools = screen.getByRole('complementary', { name: '문서 도구' });
  expect(within(tools).getByText('지금 값')).toBeInTheDocument();
  expect(within(tools).getByRole('link', { name: '발행 준비' })).toHaveAttribute(
    'href',
    '#document-ready',
  );
  const ready = screen.getByRole('region', { name: '발행 준비' });
  expect(ready).toHaveTextContent('값이 없는 칸 0');
  expect(ready).toHaveTextContent('발행 전에 채울 것이 없습니다');
  // 내보내기 · 발행 연산은 없다 — 인쇄 미리보기(브라우저 인쇄)와 문서 · 표 보기만
  expect(screen.queryByRole('button', { name: /내보내기|발행/ })).toBeNull();
  expect(screen.getByRole('button', { name: '인쇄 미리보기' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('radio', { name: '표' }));
  expect(screen.queryByRole('table', { name: '제 · 개정 이력' })).toBeNull();
});

test('내보내기는 도구 칸에 「이 프로젝트 전체(JSON)」 하나만 있고 누르면 그 프로젝트의 내보내기를 부른다', async () => {
  Object.assign(URL, { createObjectURL: () => 'blob:test', revokeObjectURL: () => undefined });
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
  try {
    renderPage();
    await screen.findByRole('article', { name: '요구사항 정의서' });
    const tools = screen.getByRole('complementary', { name: '문서 도구' });
    const buttons = within(tools)
      .getAllByRole('button')
      .map((button) => button.textContent);
    expect(buttons.filter((text) => text?.includes('내보내기') || text?.includes('JSON'))).toEqual([
      '이 프로젝트 전체(JSON)',
    ]);
    fireEvent.click(within(tools).getByRole('button', { name: '이 프로젝트 전체(JSON)' }));
    await waitFor(() =>
      expect(calls.some((call) => call.path.endsWith('/projects/p1/export'))).toBe(true),
    );
    await waitFor(() =>
      expect(within(tools).getByRole('status').textContent).toContain('내려받았습니다'),
    );
  } finally {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  }
});
