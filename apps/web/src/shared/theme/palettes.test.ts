import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEFAULT_PALETTE, PALETTES } from '../styles/generated/palettes';
import { isPalette, resolvePalette } from './theme-resolver';

const root = resolve(__dirname, '../../..');
const tokens = JSON.parse(readFileSync(resolve(root, 'design/tokens.json'), 'utf8')) as {
  base: Record<string, string>;
  palettes: {
    default: string;
    order: string[];
    options: Record<
      string,
      { name: string; light: Record<string, string>; dark: Record<string, string> }
    >;
  };
};
const css = readFileSync(resolve(root, 'src/shared/styles/generated/tokens.css'), 'utf8');

describe('색 테마 목록', () => {
  it('목록과 기본값은 토큰 데이터에서 온다', () => {
    expect(PALETTES.map((palette) => palette.id)).toEqual(tokens.palettes.order);
    expect(DEFAULT_PALETTE).toBe(tokens.palettes.default);
    expect(PALETTES.length).toBeGreaterThanOrEqual(3);
    for (const palette of PALETTES) {
      expect(palette.name).toBe(tokens.palettes.options[palette.id].name);
    }
  });

  it('색 테마는 기본 테마에 있는 토큰만 덮고 밝은 · 어두운 모양 값을 함께 가진다', () => {
    for (const [id, option] of Object.entries(tokens.palettes.options)) {
      expect(Object.keys(option.light).sort(), id).toEqual(Object.keys(option.dark).sort());
      for (const name of Object.keys(option.light)) {
        expect(tokens.base[name], `${id} ${name}`).toBeDefined();
      }
    }
  });

  it('덮는 값이 있는 색 테마는 모양마다 선택자 하나로 나간다 — 기본은 선택자가 없다', () => {
    for (const [id, option] of Object.entries(tokens.palettes.options)) {
      const has = Object.keys(option.light).length > 0;
      expect(css.includes(`:root[data-palette='${id}']`), id).toBe(has);
      expect(css.includes(`.dark[data-palette='${id}']`), id).toBe(has);
    }
  });
});

describe('색 테마 고르기', () => {
  it('목록에 있는 이름만 받는다', () => {
    expect(isPalette(DEFAULT_PALETTE)).toBe(true);
    expect(isPalette('ocean')).toBe(true);
    expect(isPalette('없는-색')).toBe(false);
    expect(isPalette(null)).toBe(false);
  });

  it('모르는 값 · 고른 적 없음은 기본 색 테마다', () => {
    expect(resolvePalette('ocean')).toBe('ocean');
    expect(resolvePalette('없는-색')).toBe(DEFAULT_PALETTE);
    expect(resolvePalette(null)).toBe(DEFAULT_PALETTE);
  });
});
