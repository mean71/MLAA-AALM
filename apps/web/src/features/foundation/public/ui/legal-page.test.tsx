import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { AxiosError, AxiosHeaders, type AxiosAdapter } from 'axios';
import { createRoutesStub } from 'react-router';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { client } from '../../../../shared/api/client';
import { createQueryClient } from '../../../../shared/api/query-client';
import { LegalPage, versionState } from './legal-page';

const originalAdapter = client.defaults.adapter;
let missing = false;

const versions: Record<number, { effective_at: string; body: string }> = {
  1: { effective_at: '2026-10-01T00:00:00Z', body: '약관 1판 본문' },
  2: { effective_at: '2026-11-01T00:00:00Z', body: '약관 2판 본문' },
};

/** 계약 모양의 대역 응답 — 버전이 없으면 2판(지금), 있으면 그 판 */
const adapter: AxiosAdapter = (config) => {
  const url = new URL(config.url ?? '', 'http://x');
  if (missing) {
    return Promise.reject(
      new AxiosError('없음', 'ERR_BAD_REQUEST', config, null, {
        status: 404,
        statusText: '',
        data: {},
        headers: new AxiosHeaders(),
        config,
      }),
    );
  }
  const version = Number(url.searchParams.get('version') ?? 2);
  return Promise.resolve({
    status: 200,
    statusText: '',
    headers: {},
    config,
    data: {
      kind: '이용약관',
      version,
      ...versions[version],
      history: [
        { version: 1, effective_at: versions[1].effective_at, summary: '첫 판' },
        { version: 2, effective_at: versions[2].effective_at },
      ],
    },
  });
};

beforeEach(() => {
  missing = false;
  client.defaults.adapter = adapter;
});
afterEach(() => {
  client.defaults.adapter = originalAdapter;
});

function renderLegal(entry = '/terms') {
  const Stub = createRoutesStub([
    { path: '/terms', Component: () => <LegalPage kind="이용약관" /> },
  ]);
  render(
    <QueryClientProvider client={createQueryClient()}>
      <Stub initialEntries={[entry]} />
    </QueryClientProvider>,
  );
}

test('시행 중인 판의 본문 · 시행일 · 변경 이력을 보인다', async () => {
  renderLegal();
  expect(await screen.findByText('약관 2판 본문')).toBeInTheDocument();
  expect(screen.getByRole('heading', { level: 1, name: '이용약관' })).toBeInTheDocument();
  expect(screen.getByText('시행 중')).toBeInTheDocument();
  expect(screen.getByRole('table', { name: '변경 이력' })).toHaveTextContent('첫 판');
  expect(screen.getByRole('table', { name: '변경 이력' })).toHaveTextContent('적힌 요지 없음');
});

test('이력에서 지난 버전을 고르면 그 판을 지난 버전 표지와 함께 보인다', async () => {
  renderLegal();
  fireEvent.click(await screen.findByRole('button', { name: '버전 1 보기' }));
  expect(await screen.findByText('약관 1판 본문')).toBeInTheDocument();
  expect(screen.getByText('지난 버전')).toBeInTheDocument();
  expect(screen.getByLabelText('버전')).toHaveValue('1');
});

test('주소에 버전이 있으면 그 판을 연다', async () => {
  renderLegal('/terms?version=1');
  expect(await screen.findByText('약관 1판 본문')).toBeInTheDocument();
});

test('게시된 판이 없으면 빈 상태 글을 보인다', async () => {
  missing = true;
  renderLegal();
  expect(await screen.findByText(/게시된 버전이 없습니다/)).toBeInTheDocument();
});

test('판의 처지 — 시행 예정 · 시행 중 · 지난 버전', () => {
  const now = Date.parse('2026-12-01T00:00:00Z');
  expect(versionState(3, '2027-01-01T00:00:00Z', 2, now)).toBe('scheduled');
  expect(versionState(2, '2026-11-01T00:00:00Z', 2, now)).toBe('current');
  expect(versionState(1, '2026-10-01T00:00:00Z', 2, now)).toBe('past');
});
