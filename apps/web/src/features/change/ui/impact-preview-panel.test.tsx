import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { AxiosError, type AxiosAdapter } from 'axios';
import { createRoutesStub } from 'react-router';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { client } from '../../../shared/api/client';
import { HttpError } from '../../../shared/api/http-error';
import { createQueryClient } from '../../../shared/api/query-client';
import type { ImpactPreview } from '../api/impact-preview';
import { ImpactPreviewPanel } from './impact-preview-panel';

const originalAdapter = client.defaults.adapter;
const adapter: AxiosAdapter = (config) =>
  config.url?.startsWith('/api/v1/projects/p1/members')
    ? Promise.resolve({
        status: 200,
        statusText: '',
        headers: {},
        config,
        data: { items: [{ id: 'm1', member_name: '담당자' }], total: 1, page: 1, size: 1 },
      })
    : Promise.reject(new AxiosError('모르는 호출', 'ERR_BAD_REQUEST', config));

beforeEach(() => {
  client.defaults.adapter = adapter;
});
afterEach(() => {
  client.defaults.adapter = originalAdapter;
});

/** 대상 하나(REQ-0001 3 → 4)를 가리키는 링크 둘 — 하나는 새로 생기고, 하나는 이미 열림 */
function preview(over: Partial<ImpactPreview> = {}): ImpactPreview {
  return {
    fingerprint: 'a'.repeat(64),
    computed_at: '2026-12-01T01:05:00Z',
    effect: '재확인 생김',
    targets: [
      {
        record_id: 'r1',
        kind: '요구',
        no: 'REQ-0001',
        title: '가',
        seen_version: 3,
        version: 3,
        new_version: 4,
      },
    ],
    first: { rows: 1, records: 1, already_open: 1, same_request: 2 },
    later: {
      records: 3,
      by_depth: [
        { depth: 2, records: 2 },
        { depth: 3, records: 1 },
      ],
      max_depth: 5,
      cut_off: true,
    },
    items: [
      {
        cause_id: 'r1',
        cause_version: 4,
        record_id: 'r2',
        kind: '요구',
        no: 'REQ-0002',
        title: '나',
        version: 2,
        via_kind: '근거',
        via_version: 3,
        assignee: { member_id: 'm1', source_record_id: 'r9', inherited: true },
        state: '생김',
      },
      {
        cause_id: 'r1',
        cause_version: 4,
        record_id: 'r3',
        kind: '요구',
        no: 'REQ-0003',
        title: '다',
        version: 1,
        via_kind: '관련',
        via_version: 2,
        state: '이미 열림',
        archived: true,
      },
    ],
    total: 2,
    page: 1,
    size: 50,
    ...over,
  } as ImpactPreview;
}

function show(props: Partial<Parameters<typeof ImpactPreviewPanel>[0]> = {}) {
  const onRecalc = vi.fn();
  const onPage = vi.fn();
  const Stub = createRoutesStub([
    {
      path: '/',
      Component: () => (
        <ImpactPreviewPanel
          projectId="p1"
          preview={preview()}
          error={null}
          fetching={false}
          onRecalc={onRecalc}
          onPage={onPage}
          changed={null}
          {...props}
        />
      ),
    },
  ]);
  render(
    <QueryClientProvider client={createQueryClient()}>
      <Stub initialEntries={['/']} />
    </QueryClientProvider>,
  );
  return { onRecalc, onPage };
}

test('읽는 중에는 수 자리와 표 자리에 뼈대를 둔다', () => {
  show({ preview: undefined });
  expect(screen.getAllByRole('status', { name: '불러오는 중…' }).length).toBeGreaterThanOrEqual(2);
  expect(screen.queryByText('새로 재확인이 붙는 기록')).not.toBeInTheDocument();
});

test('요약 수 셋 → 계산한 때 → 줄 표 — 번호는 그 기록의 추적 링크 탭으로 간다', async () => {
  show();
  const panel = screen.getByRole('region', { name: '영향과 판단' });
  expect(within(panel).getByText('새로 재확인이 붙는 기록').parentElement).toHaveTextContent('1건');
  expect(within(panel).getByText('재확인 대상 1건이 생깁니다')).toBeInTheDocument();
  expect(within(panel).getByText('이미 열려 있는 것').parentElement).toHaveTextContent('1건');
  expect(within(panel).getByText('함께 바뀌어 다시 잇는 연결').parentElement).toHaveTextContent(
    '2건',
  );
  expect(within(panel).getByText(/\d{1,2}:\d\d 계산/)).toBeInTheDocument();
  const table = within(panel).getByRole('table', { name: '승인하면 생길 재확인' });
  expect(within(table).getByRole('link', { name: 'REQ-0002' })).toHaveAttribute(
    'href',
    '/projects/p1/requirements/r2?tab=trace',
  );
  expect(within(table).getByText('이미 열림')).toBeInTheDocument();
  expect(within(table).getByText('보관됨')).toBeInTheDocument();
  expect(await within(table).findByText('담당자')).toBeInTheDocument();
  expect(within(table).getByText('물려받음')).toBeInTheDocument();
  // 대상이 하나면 원인 대상 열을 두지 않는다
  expect(within(table).queryByText('원인 대상')).not.toBeInTheDocument();
});

test('그 뒤 후보는 접힌 채 수만 보이고, 펴면 깊이별 수와 상한 너머 표지를 보인다', () => {
  show();
  const summary = screen.getByText('그 뒤 다시 볼 후보 3건');
  expect(summary.closest('summary')).toHaveTextContent('더 있음');
  expect(screen.getByText('깊이 2: 2건 · 깊이 3: 1건')).not.toBeVisible();
  fireEvent.click(summary);
  expect(screen.getByText('깊이 2: 2건 · 깊이 3: 1건')).toBeVisible();
  expect(screen.getByText('깊이 5 너머 더 있음')).toBeVisible();
});

test('가리키는 링크가 없으면 0건 글을 보이고 표를 숨긴다', () => {
  show({
    preview: preview({
      effect: '재확인 없음 — 가리키는 링크 없음',
      first: { rows: 0, records: 0, already_open: 0, same_request: 0 },
      later: { records: 0, by_depth: [], max_depth: 5, cut_off: false },
      items: [],
      total: 0,
    }),
  });
  expect(
    screen.getByText('승인해도 다시 볼 기록이 없습니다 — 대상을 가리키는 링크가 없습니다'),
  ).toBeInTheDocument();
  expect(screen.queryByRole('table')).not.toBeInTheDocument();
});

test('초안 대상이면 재확인이 생기지 않는다는 까닭을 보인다', () => {
  show({
    preview: preview({
      effect: '재확인 없음 — 초안 대상',
      first: { rows: 0, records: 0, already_open: 0, same_request: 0 },
      items: [],
      total: 0,
    }),
  });
  expect(
    screen.getByText('재확인이 생기지 않습니다 — 승인본이 없는 대상의 제안 반영입니다'),
  ).toBeInTheDocument();
  expect(screen.queryByText(/대상을 가리키는 링크가 없습니다/)).not.toBeInTheDocument();
});

test('반영할 수 없으면 효과 글을 그대로 보인다', () => {
  show({ preview: preview({ effect: '반영할 수 없음 — 대상이 그사이 바뀜' }) });
  expect(screen.getByText('반영할 수 없음 — 대상이 그사이 바뀜')).toBeInTheDocument();
});

test('계산하지 못했으면 영역 안에 오류와 [다시 시도]를 두고, [다시 계산]도 같은 일을 한다', () => {
  const error = new HttpError({
    status: 503,
    code: null,
    title: 'x',
    detail: null,
    requestId: null,
  });
  const { onRecalc } = show({ preview: undefined, error });
  expect(screen.getByRole('alert')).toHaveTextContent('영향 범위를 계산하지 못했습니다');
  fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
  expect(onRecalc).toHaveBeenCalledOnce();
});

test('대상이 둘 이상이면 원인 대상 열과 새 버전을 보이고, 달라짐 띠를 위에 둔다', () => {
  const two = preview();
  two.targets.push({
    record_id: 'r5',
    kind: '요구',
    no: 'REQ-0005',
    seen_version: 1,
    version: 1,
    new_version: 2,
  });
  const { onRecalc } = show({ preview: two, changed: { from: 1, to: 2 } });
  expect(screen.getByRole('alert')).toHaveTextContent(
    '영향 범위가 바뀌었습니다(재확인 1 → 2) — 다시 보고 승인해 주세요',
  );
  const table = screen.getByRole('table', { name: '승인하면 생길 재확인' });
  expect(within(table).getAllByText('REQ-0001 버전 4')).toHaveLength(2);
  fireEvent.click(screen.getByRole('button', { name: '다시 계산' }));
  expect(onRecalc).toHaveBeenCalledOnce();
});
