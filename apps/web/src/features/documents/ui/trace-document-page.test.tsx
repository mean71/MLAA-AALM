import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import type { AxiosAdapter } from 'axios';
import type { ReactNode } from 'react';
import { createRoutesStub } from 'react-router';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { client } from '../../../shared/api/client';
import type { DocumentView } from '../../../shared/api/generated/types.gen';
import { createQueryClient } from '../../../shared/api/query-client';
import { RequirementsDocumentPage, TraceDocumentPage } from '../index';

const originalAdapter = client.defaults.adapter;
let paths: string[] = [];
const a = { record_id: 'r1', kind: '요구', no: 'REQ-0001', version: 1, approved: false };
const b = { record_id: 'r2', kind: '요구', no: 'REQ-0002', version: 1, approved: true };
const trace: DocumentView = {
  form: '요구사항 추적표',
  form_name: '요구사항 추적표',
  project_name: '예약 서비스',
  generated_at: '2026-12-02T00:00:00Z',
  review_copy: true,
  summary: {
    '요구 수': 2,
    '승인된 요구 수': 1,
    '검증 방법 없음': 1,
    '시험 케이스 없음': 0,
    '받은 설계 없음': 2,
    '낡은 버전 참조': 1,
    '낡은 연결': 1,
  },
  sections: [
    {
      id: 'area-1',
      title: '예약 (2)',
      kind: '표',
      columns: [
        { key: 'no', title: '요구' },
        { key: 'related', title: '이어진 요구' },
        { key: 'screen', title: '화면' },
      ],
      rows: [
        {
          cells: { no: 'REQ-0001 v1', related: '관련 REQ-0002 v1 — 낡음(지금 v2)', screen: '' },
          sources: { no: [a], related: [b] },
          empty_reasons: { screen: '미연결' },
        },
      ],
    },
  ],
};
const adapter: AxiosAdapter = (config) => {
  const path = decodeURIComponent((config.url ?? '').split('?')[0]);
  paths.push(path);
  const data =
    path === '/api/v1/projects/p1/documents/요구사항 추적표'
      ? trace
      : { ...trace, form: '요구사항 정의서', form_name: '요구사항 정의서', summary: {} };
  return Promise.resolve({ config, status: 200, statusText: '', headers: {}, data });
};
beforeEach(() => {
  paths = [];
  client.defaults.adapter = adapter;
});
afterEach(() => {
  client.defaults.adapter = originalAdapter;
});
function show(page: ReactNode) {
  const Stub = createRoutesStub([{ path: '/', Component: () => page }]);
  render(
    <QueryClientProvider client={createQueryClient()}>
      <Stub />
    </QueryClientProvider>,
  );
}

test('추적표 — 미추적 항목은 요구 목록의 같은 이름으로 세고 그 요구만 거른 목록으로 간다', async () => {
  show(<TraceDocumentPage projectId="p1" />);
  expect(await screen.findByRole('heading', { name: '요구사항 추적표', level: 1 })).toBeVisible();
  expect(paths).toContain('/api/v1/projects/p1/documents/요구사항 추적표');
  const gaps = screen.getByRole('region', { name: '미추적 항목' });
  expect(within(gaps).getByRole('link', { name: '검증 방법 없음 1' })).toHaveAttribute(
    'href',
    '/projects/p1/requirements?only=' + encodeURIComponent('검증 방법 없음'),
  );
  expect(within(gaps).getByText('낡은 버전 참조 1 · 낡은 연결 1')).toBeInTheDocument();
  // 요약에 보인 셈은 식별 줄에 되풀이하지 않는다
  expect(screen.getByText('요구 수')).toBeInTheDocument();
  expect(screen.queryAllByText('받은 설계 없음')).toHaveLength(0);
});

test('추적표 — 칸의 요구 번호는 종이 토큰 링크로 그 요구의 상세로 잇고 빈 칸은 미연결로 보인다', async () => {
  show(<TraceDocumentPage projectId="p1" />);
  const table = await screen.findByRole('table', { name: '예약 (2)' });
  const no = within(table).getByRole('link', { name: 'REQ-0001 v1' });
  expect(no).toHaveAttribute('href', '/projects/p1/requirements/r1');
  // 종이 안은 종이 토큰만 — 테마의 링크 색을 쓰지 않고 인쇄에서는 밑줄을 뺀다
  expect(no.className).toContain('text-paper-text');
  expect(no.className).not.toContain('text-text-link');
  expect(no.className).toContain('print:no-underline');
  expect(within(table).getByText('미연결')).toBeInTheDocument();
});

test('추적표 — 이어진 요구는 양식의 열이 아니라 기본으로 꺼진 더 보일 열이다', async () => {
  show(<TraceDocumentPage projectId="p1" />);
  const table = await screen.findByRole('table', { name: '예약 (2)' });
  expect(within(table).queryByRole('columnheader', { name: '이어진 요구' })).toBeNull();
  fireEvent.click(screen.getByRole('checkbox', { name: '이어진 요구(요구끼리 링크 · 낡음)' }));
  const header = within(table).getByRole('columnheader', { name: '이어진 요구' });
  expect(header.className).toContain('print:hidden');
  expect(
    within(table).getByRole('link', { name: '관련 REQ-0002 v1 — 낡음(지금 v2)' }),
  ).toHaveAttribute('href', '/projects/p1/requirements/r2');
});

test('정의서에서 요구사항 추적표로 가는 길이 있다', async () => {
  show(<RequirementsDocumentPage projectId="p1" />);
  expect(await screen.findByRole('link', { name: '요구사항 추적표로' })).toHaveAttribute(
    'href',
    '/projects/p1/traceability/document',
  );
});
