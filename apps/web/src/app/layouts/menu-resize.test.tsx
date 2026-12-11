import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react';
import type { AxiosAdapter } from 'axios';
import { createRoutesStub } from 'react-router';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { client } from '../../shared/api/client';
import { createQueryClient } from '../../shared/api/query-client';
import { ThemeProvider } from '../../shared/theme/theme-provider';
import { SessionBootstrap } from '../providers/session-bootstrap';
import { APP_NAV } from './nav';
import { ShellFrame } from './shell-frame';

const ME = {
  id: '019ac0de-0000-7000-8000-000000000001',
  kind: '소유자',
  member_name: '정하람',
  email: 'haram@example.com',
  org_id: '019ac0de-0000-7000-8000-0000000000aa',
  org_name: '하람 공방',
} as const;

const originalAdapter = client.defaults.adapter;
const adapter: AxiosAdapter = (config) =>
  Promise.resolve({ status: 200, statusText: 'OK', data: ME, headers: {}, config });

beforeEach(() => {
  window.localStorage.clear();
  client.defaults.adapter = adapter;
  HTMLElement.prototype.setPointerCapture = () => {};
});
afterEach(() => {
  client.defaults.adapter = originalAdapter;
});

function renderShell() {
  const Stub = createRoutesStub([
    {
      path: '/',
      Component: () => (
        <SessionBootstrap>
          <ShellFrame nav={APP_NAV} />
        </SessionBootstrap>
      ),
      children: [{ index: true, id: 'PG-HOME-01', Component: () => <p>본문</p> }],
    },
  ]);
  render(
    <QueryClientProvider client={createQueryClient()}>
      <ThemeProvider>
        <Stub initialEntries={['/']} />
      </ThemeProvider>
    </QueryClientProvider>,
  );
}

const handle = async () => screen.findByRole('separator', { name: '메뉴 너비' });
const pointer = (el: Element, type: string, clientX: number) =>
  act(() => {
    el.dispatchEvent(new MouseEvent(type, { clientX, bubbles: true, button: 0 }));
  });
const menuWidth = () =>
  document.querySelector<HTMLElement>('.app-shell')!.style.getPropertyValue('--shell-menu');

test('경계는 기본 208을 읽어 주고 이름 · 값 · 범위를 가진다', async () => {
  renderShell();
  const bar = await handle();
  expect(bar).toHaveAttribute('aria-orientation', 'vertical');
  expect(bar).toHaveAttribute('aria-valuenow', '208');
  expect(bar).toHaveAttribute('aria-valuemin', '48');
  expect(bar).toHaveAttribute('aria-valuemax', '256');
  expect(bar).toHaveAttribute('aria-valuetext', '메뉴 너비 208픽셀');
  expect(bar).toHaveAttribute('tabindex', '0');
  expect(menuWidth()).toBe('208px');
});

test('화살표 8픽셀 · Home 하한 · End 상한 · Enter 기본, 바꾼 너비는 남고 기본이면 지운다', async () => {
  renderShell();
  const bar = await handle();
  fireEvent.keyDown(bar, { key: 'ArrowRight' });
  expect(menuWidth()).toBe('216px');
  expect(window.localStorage.getItem('mlaa.menu.width')).toBe('216');
  fireEvent.keyDown(bar, { key: 'Home' });
  expect(menuWidth()).toBe('160px');
  fireEvent.keyDown(bar, { key: 'End' });
  expect(menuWidth()).toBe('256px');
  fireEvent.keyDown(bar, { key: 'ArrowRight' });
  expect(menuWidth()).toBe('256px');
  fireEvent.keyDown(bar, { key: 'Enter' });
  expect(menuWidth()).toBe('208px');
  expect(window.localStorage.getItem('mlaa.menu.width')).toBeNull();
});

test('하한에서 왼쪽 화살표는 아이콘 줄로 접고 아이콘 줄에서 오른쪽 화살표는 하한으로 편다', async () => {
  renderShell();
  const bar = await handle();
  fireEvent.keyDown(bar, { key: 'Home' });
  fireEvent.keyDown(bar, { key: 'ArrowLeft' });
  expect(menuWidth()).toBe('48px');
  expect(bar).toHaveAttribute('aria-valuetext', '아이콘 줄로 접힘');
  expect(bar).toHaveAttribute('aria-valuenow', '48');
  fireEvent.keyDown(bar, { key: 'ArrowLeft' });
  expect(menuWidth()).toBe('48px');
  fireEvent.keyDown(bar, { key: 'ArrowRight' });
  expect(menuWidth()).toBe('160px');
});

test('끌어서 넓히고 좁히고, 하한과 아이콘 줄 가운데(104) 왼쪽으로 끌면 접히고 다시 끌면 펴진다', async () => {
  renderShell();
  const bar = await handle();
  pointer(bar, 'pointerdown', 208);
  pointer(bar, 'pointermove', 240);
  expect(menuWidth()).toBe('240px');
  pointer(bar, 'pointermove', 500);
  expect(menuWidth()).toBe('256px');
  pointer(bar, 'pointermove', 120);
  expect(menuWidth()).toBe('160px');
  pointer(bar, 'pointermove', 103);
  expect(menuWidth()).toBe('48px');
  pointer(bar, 'pointermove', 180);
  expect(menuWidth()).toBe('180px');
  pointer(bar, 'pointerup', 180);
  expect(window.localStorage.getItem('mlaa.menu.width')).toBe('180');
  expect(window.localStorage.getItem('mlaa.menu.collapsed')).toBe('0');
});

test('두 번 누르면 기본 너비로 돌아온다', async () => {
  window.localStorage.setItem('mlaa.menu.width', '240');
  renderShell();
  const bar = await handle();
  expect(menuWidth()).toBe('240px');
  fireEvent.doubleClick(bar);
  expect(menuWidth()).toBe('208px');
  expect(window.localStorage.getItem('mlaa.menu.width')).toBeNull();
});

test('남은 너비가 범위를 벗어나면 버리고 기본 너비를 쓴다', async () => {
  window.localStorage.setItem('mlaa.menu.width', '900');
  renderShell();
  await handle();
  expect(menuWidth()).toBe('208px');
});

test('메뉴 이름은 줄여도 전체 이름을 제목으로 가진다', async () => {
  renderShell();
  await handle();
  const link = screen.getByRole('link', { name: '프로젝트' });
  expect(link).toHaveAttribute('title', '프로젝트');
});
