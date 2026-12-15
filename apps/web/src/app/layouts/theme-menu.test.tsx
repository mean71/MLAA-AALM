import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, test } from 'vitest';
import { PALETTES } from '../../shared/styles/generated/palettes';
import { ThemeProvider } from '../../shared/theme/theme-provider';
import { ThemeMenu } from './theme-menu';

beforeEach(() => {
  window.localStorage.clear();
  document.documentElement.className = '';
  delete document.documentElement.dataset.palette;
});

function open() {
  render(
    <ThemeProvider>
      <ThemeMenu />
    </ThemeProvider>,
  );
  fireEvent.click(screen.getByRole('button', { name: '테마 고르기' }));
}

test('테마 고르기는 모양 셋과 토큰 데이터의 색 테마를 모두 보이고 지금 고른 것을 표시한다', () => {
  open();
  expect(screen.getByRole('radio', { name: '어둡게' })).toBeChecked();
  expect(screen.getByRole('radio', { name: '밝게' })).not.toBeChecked();
  expect(screen.getByRole('radio', { name: '기기 따름' })).not.toBeChecked();
  for (const palette of PALETTES) {
    expect(screen.getByRole('radio', { name: palette.name })).toBeInTheDocument();
  }
  expect(screen.getByRole('radio', { name: PALETTES[0].name })).toBeChecked();
});

test('색 테마를 고르면 문서 뿌리에 걸리고 기억한다 — 모양은 그대로다', () => {
  open();
  fireEvent.click(screen.getByRole('radio', { name: '바다' }));
  expect(document.documentElement.dataset.palette).toBe('ocean');
  expect(window.localStorage.getItem('mlaa.palette')).toBe('ocean');
  expect(document.documentElement).toHaveClass('dark');
  fireEvent.click(screen.getByRole('radio', { name: PALETTES[0].name }));
  expect(document.documentElement.dataset.palette).toBeUndefined();
});

test('모양을 고르면 색 테마는 그대로 두고 모양만 바뀐다', () => {
  open();
  fireEvent.click(screen.getByRole('radio', { name: '노을' }));
  fireEvent.click(screen.getByRole('radio', { name: '밝게' }));
  expect(document.documentElement).not.toHaveClass('dark');
  expect(document.documentElement.dataset.palette).toBe('sunset');
  expect(window.localStorage.getItem('mlaa.appearance')).toBe('light');
});

test('Esc로 닫는다', () => {
  open();
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(screen.queryByRole('radio', { name: '밝게' })).not.toBeInTheDocument();
});
