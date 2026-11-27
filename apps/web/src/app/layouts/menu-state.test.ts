import { describe, expect, it } from 'vitest';
import { menuMode } from './menu-state';

const base = { collapsedOnDesktop: false, openedOnTablet: false, drawerOpen: false };

describe('왼쪽 메뉴 모양 고르기', () => {
  it('PC는 처음에 펼침, 접으면 아이콘 줄', () => {
    expect(menuMode('desktop', base)).toBe('open');
    expect(menuMode('desktop', { ...base, collapsedOnDesktop: true })).toBe('rail');
  });

  it('태블릿은 처음에 아이콘 줄, 펴면 본문 옆에 놓인다', () => {
    expect(menuMode('tablet', base)).toBe('rail');
    expect(menuMode('tablet', { ...base, openedOnTablet: true })).toBe('open');
  });

  it('태블릿은 PC에서 접어 둔 상태를 따르지 않는다', () => {
    expect(menuMode('tablet', { ...base, collapsedOnDesktop: true, openedOnTablet: true })).toBe(
      'open',
    );
  });

  it('휴대폰은 숨김, 열면 서랍', () => {
    expect(menuMode('phone', base)).toBe('hidden');
    expect(menuMode('phone', { ...base, drawerOpen: true })).toBe('drawer');
  });
});
