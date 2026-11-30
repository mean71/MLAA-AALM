import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { AxiosError, AxiosHeaders, type AxiosAdapter } from 'axios';
import { createRoutesStub } from 'react-router';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { client } from '../../shared/api/client';
import { createQueryClient } from '../../shared/api/query-client';
import { PublicHead } from './public-head';

const originalAdapter = client.defaults.adapter;
let signedIn = false;

/** 내 계정 조회 — 로그인했으면 계정, 아니면 401 */
const adapter: AxiosAdapter = (config) => {
  if (signedIn) {
    return Promise.resolve({
      status: 200,
      statusText: '',
      headers: {},
      config,
      data: { member_name: '하람', org_name: '하람 공방', kind: '작업' },
    });
  }
  return Promise.reject(
    new AxiosError('로그인 필요', 'ERR_BAD_REQUEST', config, null, {
      status: 401,
      statusText: '',
      data: {},
      headers: new AxiosHeaders(),
      config,
    }),
  );
};

beforeEach(() => {
  signedIn = false;
  client.defaults.adapter = adapter;
});
afterEach(() => {
  client.defaults.adapter = originalAdapter;
});

function renderHead(variant: 'public' | 'auth-login' | 'auth', entry = '/about') {
  const Stub = createRoutesStub([{ path: '*', Component: () => <PublicHead variant={variant} /> }]);
  render(
    <QueryClientProvider client={createQueryClient()}>
      <Stub initialEntries={[entry]} />
    </QueryClientProvider>,
  );
}

test('로그인 전 — 로고는 첫 주소로, 소개 링크와 로그인 단추가 있다', async () => {
  renderHead('public');
  expect(screen.getByRole('link', { name: 'MLAA' })).toHaveAttribute('href', '/');
  expect(screen.getByRole('link', { name: '소개' })).toHaveAttribute('href', '/about');
  expect(await screen.findByRole('link', { name: '로그인' })).toHaveAttribute('href', '/login');
  expect(screen.queryByRole('link', { name: '내 대시보드' })).toBeNull();
});

test('로그인 화면에서는 로그인 단추를 두지 않는다', async () => {
  renderHead('auth-login', '/login');
  expect(screen.getByRole('link', { name: '소개' })).toBeInTheDocument();
  // 세션이 정해진 뒤에도 없다
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(screen.queryByRole('link', { name: '로그인' })).toBeNull();
});

test('로그인했으면 로그인 자리에 내 대시보드를 둔다', async () => {
  signedIn = true;
  renderHead('public');
  expect(await screen.findByRole('link', { name: '내 대시보드' })).toHaveAttribute('href', '/');
  expect(screen.queryByRole('link', { name: '로그인' })).toBeNull();
});

test('소개 화면들에 있을 때 소개 링크에 지금 위치를 단다', () => {
  renderHead('public', '/about/tour');
  expect(screen.getByRole('link', { name: '소개' })).toHaveAttribute('aria-current', 'page');
});
