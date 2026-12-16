import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import type { AxiosAdapter } from 'axios';
import { createRoutesStub } from 'react-router';
import { afterEach, beforeEach, expect, test } from 'vitest';

import { client } from '../../../shared/api/client';
import { createQueryClient } from '../../../shared/api/query-client';
import { ArchitectureDefinitionPage } from './definition-page';
import { ArchitectureDriversPage } from './drivers-page';
import { ArchitectureViewsPage } from './views-page';

const originalAdapter = client.defaults.adapter;
let paths: string[] = [];
let writable = false;
let posts: string[] = [];

const element = (id: string, title: string, kind: string, extra: object = {}) => ({
  id,
  no: 'AEL-' + id,
  title,
  kind,
  phase: '현행',
  version: 1,
  approved: false,
  ...extra,
});

const CONTEXT = {
  view: 'context',
  environments: ['운영'],
  elements: [
    element('1', '사용자', '사람'),
    element('2', '업무 시스템', '대상 시스템'),
    element('3', '인증 서비스', '바깥 시스템'),
    element('4', '혼자인 시스템', '바깥 시스템'),
  ],
  relations: [
    {
      id: 'r1',
      no: 'ARL-1',
      from_id: '1',
      to_id: '2',
      what: '화면 요청',
      tech: 'HTTPS',
      version: 1,
      merged: 2,
    },
    { id: 'r2', no: 'ARL-2', from_id: '2', to_id: '3', what: '로그인 확인', version: 1, merged: 1 },
  ],
};

const sections = Array.from({ length: 12 }, (_, i) => ({
  id: 's' + (i + 1),
  title: i + 1 + ' 절',
  level: 1,
  kind: [1, 4, 6, 8, 12].includes(i + 1) ? '글' : '표',
  ...(i === 0 ? { text: '요구와 설계를 잇는다' } : {}),
  ...(i === 2
    ? {
        columns: [
          { key: 'no', title: '번호' },
          { key: 'title', title: '이름' },
        ],
        rows: [{ cells: { no: 'AEL-1', title: '사용자' }, sources: {}, empty_reasons: {} }],
      }
    : [1, 4, 6, 8, 12].includes(i + 1)
      ? {}
      : { columns: [{ key: 'no', title: '번호' }], rows: [] }),
}));

/** 목록 조회의 종류 — 주소의 질의나 axios 질의 값 어디에 있어도 읽는다 */
function wantsKind(config: Parameters<AxiosAdapter>[0], kind: string): boolean {
  const query = new URLSearchParams(decodeURIComponent((config.url ?? '').split('?')[1] ?? ''));
  const params = config.params as Record<string, unknown> | undefined;
  return query.get('kind') === kind || String(params?.kind ?? '') === kind;
}

const adapter: AxiosAdapter = (config) => {
  const path = decodeURIComponent((config.url ?? '').split('?')[0]);
  paths.push(path);
  let data: unknown = {};
  if (path.endsWith('/me/permissions'))
    data = {
      actions: writable ? ['P-ARCH-WRITE', 'P-VIEW-CONTENT'] : ['P-VIEW-CONTENT'],
      record_kind_actions: {
        '아키텍처 요소': 'P-ARCH-WRITE',
        제약: 'P-ARCH-WRITE',
        '품질 속성 시나리오': 'P-ARCH-WRITE',
      },
      project_archived: false,
    };
  else if (path.endsWith('/architecture/views/context')) data = CONTEXT;
  else if (path.endsWith('/architecture/drivers'))
    data = {
      scenarios: [
        {
          id: 'q1',
          no: 'QAS-0001',
          title: '목록이 빨리 뜬다',
          version: 1,
          approved: false,
          field_values: {
            'qas.attr': '성능',
            'qas.sub': '응답',
            'qas.stimulus': '목록을 연다',
            'qas.response': '목록이 보인다',
            'qas.target': '2',
            'qas.unit': '초',
            'qas.importance': '상',
            'qas.difficulty': '중',
            'qas.driver': true,
          },
          decisions: [{ id: 'd1', no: 'DEC-0001', title: '한 서버로 시작' }],
          requirements: [{ id: 'q9', no: 'REQ-0009', title: '목록 응답' }],
        },
      ],
      constraints: [
        {
          id: 'c1',
          no: 'CNS-0001',
          title: '사내 망에서만 연다',
          version: 3,
          approved: false,
          field_values: { 'cns.kind': '기술', 'cns.driver': false },
          decisions: [],
          requirements: [],
        },
      ],
      decisions: [
        { id: 'd1', no: 'DEC-0001', title: '한 서버로 시작', state: '제안', targets: [] },
      ],
      risks: [],
    };
  else if (config.method === 'post' && /\/records\/[^/]+\/(delete|restore)$/.test(path)) {
    posts.push(path + ' ' + String(config.data));
    data = { id: path.split('/')[path.split('/').length - 2] };
  } else if (path.endsWith('/referrers')) data = { items: [], page: 1, size: 100, total: 0 };
  else if (path.endsWith('/projects/p1/records'))
    data = {
      items: wantsKind(config, '제약')
        ? [
            {
              id: 'c2',
              no: 'CNS-0002',
              title: '옛 망 규칙',
              kind: '제약',
              version: 2,
              trashed_at: '2026-12-16T00:00:00Z',
            },
          ]
        : [],
      page: 1,
      size: 25,
      total: wantsKind(config, '제약') ? 1 : 0,
    };
  else if (path.endsWith('/documents/아키텍처 정의서'))
    data = {
      form: '아키텍처 정의서',
      form_name: '아키텍처 정의서',
      project_name: '설계 프로젝트',
      generated_at: '2026-12-08T00:00:00Z',
      review_copy: true,
      filters: {},
      summary: { '채운 절': 2, '미정 절': 10, '해당 없음 절': 0 },
      sections,
      publish_checks: [],
    };
  return Promise.resolve({ data, status: 200, statusText: '', headers: {}, config });
};

beforeEach(() => {
  paths = [];
  posts = [];
  writable = false;
  client.defaults.adapter = adapter;
});
afterEach(() => {
  client.defaults.adapter = originalAdapter;
});

function show(path: string) {
  const Stub = createRoutesStub([
    {
      path: '/projects/p1/architecture/views/context',
      Component: () => <ArchitectureViewsPage projectId="p1" view="context" />,
    },
    {
      path: '/projects/p1/architecture/drivers',
      Component: () => <ArchitectureDriversPage projectId="p1" />,
    },
    {
      path: '/projects/p1/architecture',
      Component: () => <ArchitectureDefinitionPage projectId="p1" />,
    },
    { path: '*', Component: () => <p>다른 화면</p> },
  ]);
  return render(
    <QueryClientProvider client={createQueryClient()}>
      <Stub initialEntries={[path]} />
    </QueryClientProvider>,
  );
}

test('뷰 — 그림의 상자와 번호 붙은 관계 표, 상자를 고르면 이웃이 보이고 Esc로 푼다', async () => {
  show('/projects/p1/architecture/views/context');
  const box = await screen.findByRole('button', { name: /^사용자 — 사람/ });
  expect(screen.getByRole('group', { name: '맥락 뷰 그림 — 상자 4 · 선 2' })).toBeInTheDocument();
  expect(screen.getByText('(관계 2건)')).toBeInTheDocument();
  fireEvent.click(box);
  const side = screen.getByRole('complementary', { name: '고른 요소의 이웃' });
  expect(within(side).getByText(/보냄 — 화면 요청/)).toBeInTheDocument();
  fireEvent.keyDown(box, { key: 'Escape' });
  // 이웃 패널은 고를 때만 열린다 — 풀면 닫혀 그림이 넓어진다
  expect(screen.queryByRole('complementary', { name: '고른 요소의 이웃' })).toBeNull();
});

test('뷰 — 화살표 키로 다음 상자로 옮기고, 빠진 것만에서 관계 없는 요소만 남긴다', async () => {
  show('/projects/p1/architecture/views/context');
  const box = await screen.findByRole('button', { name: /^사용자 — 사람/ });
  box.focus();
  fireEvent.keyDown(box, { key: 'ArrowDown' });
  expect(document.activeElement).toBe(screen.getByRole('button', { name: /^업무 시스템/ }));
  fireEvent.change(screen.getByRole('combobox', { name: '빠진 것만' }), {
    target: { value: '관계 없는 요소' },
  });
  expect(await screen.findByRole('button', { name: /^혼자인 시스템/ })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /^사용자 — 사람/ })).toBeNull();
});

test('드라이버 — 시나리오 줄을 고르면 옆 상세에서 다루는 결정 · 이은 요구로 건너간다', async () => {
  show('/projects/p1/architecture/drivers');
  const row = await screen.findByText('목록이 빨리 뜬다');
  expect(screen.getByText('2 초')).toBeInTheDocument();
  fireEvent.click(row);
  const side = screen.getByRole('complementary', { name: /QAS-0001/ });
  expect(within(side).getByRole('link', { name: /DEC-0001/ })).toHaveAttribute(
    'href',
    '/projects/p1/decisions/d1',
  );
  expect(within(side).getByRole('link', { name: /REQ-0009/ })).toHaveAttribute(
    'href',
    '/projects/p1/requirements/q9',
  );
  fireEvent.click(screen.getByRole('tab', { name: '유틸리티 트리' }));
  expect(await screen.findByLabelText(/유틸리티 트리 — 품질 속성 1/)).toBeInTheDocument();
});

test('정의서 — 목차는 절 열둘과 채움 · 미정, 개요 표에서 절을 고르면 그 절의 기록 표가 보인다', async () => {
  show('/projects/p1/architecture');
  const toc = await screen.findByRole('navigation', { name: '정의서 목차 — 절 12개' });
  expect(within(toc).getAllByRole('button')).toHaveLength(13);
  expect(within(toc).getAllByText('미정').length).toBeGreaterThan(5);
  const overview = screen.getByRole('table');
  expect(within(overview).getAllByRole('row')).toHaveLength(13);
  fireEvent.click(within(toc).getByRole('button', { name: /3 절/ }));
  const records = await screen.findByRole('table', { name: '3 절 — 기록 표' });
  expect(within(records).getByText('사용자')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: '원천 기록으로 ›' })).toHaveAttribute(
    'href',
    '/projects/p1/architecture/views/context',
  );
});

test('쓰기 권한이 없으면 뷰에 더하기 · 편집 단추가 없다', async () => {
  show('/projects/p1/architecture/views/context');
  await screen.findByRole('button', { name: /^사용자 — 사람/ });
  expect(screen.queryByRole('button', { name: '요소 더하기' })).toBeNull();
  expect(screen.queryByRole('button', { name: '관계 더하기' })).toBeNull();
});

test('쓰기 권한이 있으면 뷰에 더하기 단추가 있고, 고른 요소에서 편집 · 관계 잇기가 열린다', async () => {
  writable = true;
  show('/projects/p1/architecture/views/context');
  const box = await screen.findByRole('button', { name: /^사용자 — 사람/ });
  expect(await screen.findByRole('button', { name: '요소 더하기' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: '관계 더하기' })).toBeInTheDocument();
  fireEvent.click(box);
  expect(screen.getByRole('button', { name: '이 요소 편집' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: '이 요소에서 관계 더하기' })).toBeInTheDocument();
});

test('드라이버 — 쓰기 권한이 있으면 시나리오 더하기가 열려 칸이 보인다', async () => {
  writable = true;
  show('/projects/p1/architecture/drivers');
  fireEvent.click(await screen.findByRole('button', { name: '시나리오 · 제약 더하기' }));
  expect(await screen.findByLabelText(/자극원/)).toBeInTheDocument();
  expect(screen.getAllByLabelText(/^목표치/).length).toBeGreaterThan(0);
});

test('절 글 — 이름 칸 없이 열리고, 「해당 없음」을 켜야 까닭 칸이 나온다', async () => {
  writable = true;
  show('/projects/p1/architecture?sec=1');
  fireEvent.click(await screen.findByRole('button', { name: '글 편집' }));
  const toggle = await screen.findByLabelText('해당 없음(검토함)');
  expect(screen.queryByLabelText('이름')).toBeNull();
  expect(screen.queryByLabelText('해당 없음의 까닭')).toBeNull();
  fireEvent.click(toggle);
  expect(screen.getByLabelText('해당 없음의 까닭')).toBeInTheDocument();
});

test('드라이버 — 쓰는 중에 「무엇을 적나」를 바꿔도 이름이 남는다', async () => {
  writable = true;
  show('/projects/p1/architecture/drivers');
  fireEvent.click(await screen.findByRole('button', { name: '시나리오 · 제약 더하기' }));
  fireEvent.change(await screen.findByLabelText('이름'), { target: { value: '한국어 화면' } });
  fireEvent.click(screen.getByRole('radio', { name: '제약' }));
  expect(screen.getByLabelText('이름')).toHaveValue('한국어 화면');
  expect(screen.queryByLabelText(/자극원/)).toBeNull();
});

test('드라이버 — 제약을 휴지통으로 옮기면 그 자리에서 되돌리고, 휴지통 보기에서 그 탭의 제약을 복원할 수 있다', async () => {
  writable = true;
  show('/projects/p1/architecture/drivers?view=제약');
  fireEvent.click(await screen.findByText('사내 망에서만 연다'));
  const side = screen.getByRole('complementary', { name: /CNS-0001/ });
  fireEvent.click(within(side).getByRole('button', { name: '삭제' }));
  const confirm = await screen.findByRole('group', { name: '휴지통으로 옮기기' });
  fireEvent.click(await within(confirm).findByRole('button', { name: /옮기기/ }));
  fireEvent.click(await screen.findByRole('button', { name: '되돌리기' }));
  expect(await screen.findByText(/되돌렸습니다/)).toBeInTheDocument();
  expect(posts.some((p) => p.includes('/records/c1/delete'))).toBe(true);
  expect(
    posts.some((p) => p.includes('/records/c1/restore') && p.includes('"base_version":3')),
  ).toBe(true);

  fireEvent.click(screen.getByRole('button', { name: '휴지통' }));
  expect(await screen.findByText('옛 망 규칙')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: '복원 — CNS-0002' })).toBeInTheDocument();
  expect(screen.queryByText('사내 망에서만 연다')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '되돌리기' })).not.toBeInTheDocument();
});
