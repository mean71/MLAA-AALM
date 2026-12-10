import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { type AxiosAdapter } from 'axios';
import { createRoutesStub } from 'react-router';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { client } from '../../shared/api/client';
import { createQueryClient } from '../../shared/api/query-client';
import { HelpMenu } from './help-menu';

const original = client.defaults.adapter;
let statusUrl: string | null = null;
const adapter: AxiosAdapter = (config) =>
  Promise.resolve({
    status: 200,
    statusText: 'OK',
    headers: {},
    config,
    data: {
      kind: '운영 고지',
      version: 1,
      body: '고지',
      effective_at: '2026-12-01T00:00:00Z',
      ...(statusUrl ? { status_page_url: statusUrl } : {}),
    },
  });
beforeEach(() => {
  statusUrl = null;
  client.defaults.adapter = adapter;
});
afterEach(() => {
  client.defaults.adapter = original;
});

function renderMenu() {
  const Stub = createRoutesStub([
    {
      path: '/',
      Component: () => (
        <QueryClientProvider client={createQueryClient()}>
          <HelpMenu />
          <p>바깥</p>
        </QueryClientProvider>
      ),
    },
    { path: '/about', Component: () => <p>기능 설명 화면</p> },
  ]);
  render(<Stub initialEntries={['/']} />);
}

test('물음표 단추를 누르면 서비스 설명의 두 탭과 약관 · 처리방침으로 가는 링크가 작은 창으로 열린다', () => {
  renderMenu();
  const button = screen.getByRole('button', { name: '소개 · 도움말' });
  expect(button).toHaveAttribute('aria-expanded', 'false');
  fireEvent.click(button);
  expect(button).toHaveAttribute('aria-expanded', 'true');
  expect(screen.getByRole('link', { name: '기능 설명' })).toHaveAttribute('href', '/about');
  expect(screen.getByRole('link', { name: '시연 안내' })).toHaveAttribute('href', '/about/tour');
  expect(screen.getByRole('link', { name: '이용약관' })).toHaveAttribute('href', '/terms');
  expect(screen.getByRole('link', { name: '개인정보 처리방침' })).toHaveAttribute(
    'href',
    '/privacy',
  );
});

test('상태 페이지 주소가 없으면 서비스 상태 링크 자리를 비운다', async () => {
  renderMenu();
  fireEvent.click(screen.getByRole('button', { name: '소개 · 도움말' }));
  await waitFor(() => expect(screen.getByRole('link', { name: '이용약관' })).toBeInTheDocument());
  expect(screen.queryByRole('link', { name: /서비스 상태/ })).toBeNull();
});

test('상태 페이지 주소가 있으면 서비스 상태 링크를 보인다', async () => {
  statusUrl = 'https://status.example.test/';
  renderMenu();
  fireEvent.click(screen.getByRole('button', { name: '소개 · 도움말' }));
  const link = await screen.findByRole('link', { name: /서비스 상태/ });
  expect(link).toHaveAttribute('href', 'https://status.example.test/');
  expect(link).toHaveAttribute('target', '_blank');
});

test('Esc · 바깥 누름으로 닫힌다', () => {
  renderMenu();
  fireEvent.click(screen.getByRole('button', { name: '소개 · 도움말' }));
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(screen.queryByRole('link', { name: '기능 설명' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '소개 · 도움말' }));
  fireEvent.pointerDown(screen.getByText('바깥'));
  expect(screen.queryByRole('link', { name: '기능 설명' })).toBeNull();
});
