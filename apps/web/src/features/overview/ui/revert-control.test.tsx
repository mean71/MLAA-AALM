import { expect, test } from 'vitest';
import { revertMode, revertTarget } from './revert-control';

test('되돌릴 버전은 지금 버전이 아닌 쪽 — 둘 다 지난 버전이면 앞 버전', () => {
  expect(revertTarget(2, 5, 5)).toBe(2);
  expect(revertTarget(5, 3, 5)).toBe(3);
  expect(revertTarget(2, 4, 5)).toBe(2);
});

test('초안 기록의 지난 버전을 골랐고 쓸 수 있으면 단추', () => {
  expect(revertMode({ state: '초안' }, true, 5, 3)).toBe('button');
  expect(revertMode({ state: '승인 뒤 고침' }, true, 5, 3)).toBe('button');
});

test('지금 버전이 승인본이면 단추 대신 변경 요청 안내', () => {
  expect(revertMode({ state: '승인' }, true, 5, 3)).toBe('approved');
});

test('쓸 수 없거나 · 지금 버전을 골랐거나 · 휴지통 · 폐기 · 기록을 아직 못 읽었으면 아무것도 없다', () => {
  expect(revertMode({ state: '초안' }, false, 5, 3)).toBe('none');
  expect(revertMode({ state: '초안' }, true, 5, 5)).toBe('none');
  expect(revertMode({ state: '초안', trashed_at: '2026-12-15T05:00:00Z' }, true, 5, 3)).toBe(
    'none',
  );
  expect(revertMode({ state: '폐기' }, true, 5, 3)).toBe('none');
  expect(revertMode(undefined, true, 5, 3)).toBe('none');
});
