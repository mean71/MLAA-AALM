import { describe, expect, it } from 'vitest';
import {
  DEFAULT_APPEARANCE,
  isAppearance,
  resolveAppearance,
  toggledAppearance,
} from './theme-resolver';

describe('적용할 모양 고르기', () => {
  it('사용자가 고른 밝음 · 어두움은 기기 설정이 덮지 못한다', () => {
    expect(resolveAppearance('light', true)).toBe('light');
    expect(resolveAppearance('dark', false)).toBe('dark');
  });

  it('기기 따름이면 기기 설정을 따른다', () => {
    expect(resolveAppearance('system', true)).toBe('dark');
    expect(resolveAppearance('system', false)).toBe('light');
  });

  it('고른 적이 없으면 기기 설정과 상관없이 어두움이다', () => {
    expect(DEFAULT_APPEARANCE).toBe('dark');
    expect(resolveAppearance(DEFAULT_APPEARANCE, false)).toBe('dark');
  });

  it('바꾸기 단추는 지금 보이는 모양의 반대를 고른다', () => {
    expect(toggledAppearance('dark')).toBe('light');
    expect(toggledAppearance('light')).toBe('dark');
  });

  it('저장된 값이 모르는 값이면 받지 않는다', () => {
    expect(isAppearance('dark')).toBe(true);
    expect(isAppearance('sepia')).toBe(false);
    expect(isAppearance(null)).toBe(false);
  });
});
