import { beforeEach, expect, test } from 'vitest';
import { DEFAULT_PALETTE } from '../styles/generated/palettes';
import { PALETTE_BOOT_SCRIPT, PALETTE_KEY } from './palette-boot';

// 문서 머리에 나가는 글을 그대로 실행해 본다 — 우리가 만든 고정 글이라 실행해도 된다
// eslint-disable-next-line no-new-func
const boot = () => new Function(PALETTE_BOOT_SCRIPT)();

beforeEach(() => {
  window.localStorage.clear();
  delete document.documentElement.dataset.palette;
});

test('기억한 색 테마를 첫 그림 전에 문서 뿌리에 건다', () => {
  window.localStorage.setItem(PALETTE_KEY, 'ocean');
  boot();
  expect(document.documentElement.dataset.palette).toBe('ocean');
});

test('고른 적이 없거나 기본이면 걸지 않는다', () => {
  boot();
  expect(document.documentElement.dataset.palette).toBeUndefined();
  window.localStorage.setItem(PALETTE_KEY, DEFAULT_PALETTE);
  boot();
  expect(document.documentElement.dataset.palette).toBeUndefined();
});

test('이름 모양이 아닌 값은 걸지 않는다', () => {
  window.localStorage.setItem(PALETTE_KEY, '"><script>');
  boot();
  expect(document.documentElement.dataset.palette).toBeUndefined();
});
