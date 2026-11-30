import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { AxiosError, AxiosHeaders, type AxiosAdapter } from 'axios';
import { createRoutesStub } from 'react-router';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { client } from '../../../../shared/api/client';
import { createQueryClient } from '../../../../shared/api/query-client';
import { AboutPage } from './about-page';

const originalAdapter = client.defaults.adapter;
let noticeStatus = 200;
let hold = false;
let calls: string[] = [];

/** 계약 모양의 대역 응답 — 고지 문서 한 판 */
const adapter: AxiosAdapter = (config) => {
  calls.push(`${config.url}?${new URLSearchParams(config.params as Record<string, string>)}`);
  if (hold) return new Promise(() => {});
  if (noticeStatus === 200) {
    return Promise.resolve({
      status: 200,
      statusText: '',
      headers: {},
      config,
      data: {
        kind: '운영 고지',
        version: 3,
        effective_at: '2026-12-01T00:00:00Z',
        body: '운영 주체: 시험 운영자\n공개 시범 운영 기간: 12월',
      },
    });
  }
  return Promise.reject(
    new AxiosError('실패', 'ERR_BAD_REQUEST', config, null, {
      status: noticeStatus,
      statusText: '',
      data: {},
      headers: new AxiosHeaders(),
      config,
    }),
  );
};

beforeEach(() => {
  noticeStatus = 200;
  hold = false;
  calls = [];
  client.defaults.adapter = adapter;
});
afterEach(() => {
  client.defaults.adapter = originalAdapter;
});

function renderAbout() {
  const Stub = createRoutesStub([
    { path: '/about', Component: AboutPage },
    { path: '/signup', Component: () => <p>가입 화면</p> },
  ]);
  render(
    <QueryClientProvider client={createQueryClient()}>
      <Stub initialEntries={['/about']} />
    </QueryClientProvider>,
  );
}

test('한 줄 소개와 운영 고지의 버전 · 시행일 · 본문을 보인다', async () => {
  renderAbout();
  expect(screen.getByRole('heading', { level: 1, name: 'MLAA' })).toBeInTheDocument();
  expect(screen.getByText(/승인과 변경 요청으로만 바꾸는 서비스/)).toBeInTheDocument();
  expect(await screen.findByText(/운영 주체: 시험 운영자/)).toBeInTheDocument();
  expect(screen.getByText(/버전 3 · .*부터 시행/)).toBeInTheDocument();
  expect(decodeURIComponent(calls[0])).toContain('kind=운영 고지');
});

test('운영 고지가 아직 없으면 그 자리에만 준비 중을 보인다', async () => {
  noticeStatus = 404;
  renderAbout();
  expect(await screen.findByText('운영 고지를 준비하고 있습니다')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: '무료로 시작하기' })).toBeInTheDocument();
});

test('운영 고지를 읽지 못하면 그 자리에 다시 시도를 둔다', async () => {
  noticeStatus = 500;
  renderAbout();
  expect(await screen.findByRole('alert')).toHaveTextContent('운영 고지를 불러오지 못했습니다');
  noticeStatus = 200;
  fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
  expect(await screen.findByText(/운영 주체: 시험 운영자/)).toBeInTheDocument();
});

test('읽는 동안에는 고지 자리만 뼈대를 둔다', () => {
  hold = true;
  renderAbout();
  expect(screen.getByRole('status', { name: '불러오는 중…' })).toBeInTheDocument();
  expect(screen.getByText(/승인과 변경 요청으로만 바꾸는 서비스/)).toBeInTheDocument();
});

test('시작 단추는 가입으로, 로그인 링크는 로그인으로 간다', async () => {
  renderAbout();
  expect(screen.getByRole('link', { name: '무료로 시작하기' })).toHaveAttribute('href', '/signup');
  expect(screen.getByRole('link', { name: '로그인' })).toHaveAttribute('href', '/login');
  expect(screen.getByRole('navigation', { name: '소개' })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: '서비스 소개' })).toHaveAttribute('aria-current', 'page');
  fireEvent.click(screen.getByRole('link', { name: '무료로 시작하기' }));
  expect(await screen.findByText('가입 화면')).toBeInTheDocument();
});

test('준비 중인 기능을 준비 중 표지와 함께 보이고, 기능 설명으로 가는 길을 둔다', () => {
  renderAbout();
  const block = screen.getByRole('region', { name: '준비 중인 기능' });
  expect(within(block).getByRole('heading', { name: '에이전트 연결' })).toBeInTheDocument();
  expect(within(block).getAllByText('준비 중').length).toBeGreaterThan(1);
  expect(within(block).getByRole('link', { name: '기능 설명에서 모두 보기' })).toHaveAttribute(
    'href',
    '/about/features',
  );
  expect(within(block).queryByRole('link', { name: '무료로 시작하기' })).toBeNull();
});

test('첫 화면 아래에 지금 쓸 수 있는 기능을 먼저, 준비 중인 기능을 뒤에 둔다', () => {
  renderAbout();
  const headings = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
  expect(headings.indexOf('지금 쓸 수 있는 기능')).toBeLessThan(headings.indexOf('준비 중인 기능'));
  const ready = screen.getByRole('region', { name: '지금 쓸 수 있는 기능' });
  expect(within(ready).getByText('계정과 조직')).toBeInTheDocument();
  expect(within(ready).getByText('가입하면 조직과 소유자 계정이 생깁니다')).toBeInTheDocument();
  expect(
    within(ready).getByRole('link', { name: '계정과 조직 — 시연 안내에서 해 보기' }),
  ).toHaveAttribute('href', '/about/tour#account');
  expect(within(ready).queryByText('준비 중')).toBeNull();
});
