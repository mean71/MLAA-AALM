import { DEFAULT_PALETTE, PALETTES } from '../styles/generated/palettes';

/** 사용자가 고르는 모양 — 고른 적이 없으면 어두움(DEFAULT_APPEARANCE) */
export type Appearance = 'light' | 'dark' | 'system';

/** 문서 뿌리에 걸리는 모양 */
export type AppliedAppearance = 'light' | 'dark';

export const APPEARANCES: readonly Appearance[] = ['light', 'dark', 'system'];

/** 고른 적이 없을 때의 모양 — 제품 기본은 어두움이다. 기기 따름은 사용자가 골랐을 때만 */
export const DEFAULT_APPEARANCE: Appearance = 'dark';

export function isAppearance(value: unknown): value is Appearance {
  return typeof value === 'string' && (APPEARANCES as readonly string[]).includes(value);
}

/**
 * 적용할 모양을 고른다. 같은 입력이면 같은 결과다.
 * - 사용자가 밝음 · 어두움을 골랐으면 그대로
 * - 기기 따름이면 기기 설정(어두운 모양을 좋아하는가)
 */
export function resolveAppearance(
  setting: Appearance,
  deviceprefersDark: boolean,
): AppliedAppearance {
  if (setting === 'system') {
    return deviceprefersDark ? 'dark' : 'light';
  }
  return setting;
}

/** 상단 바의 단추 — 지금 보이는 모양의 반대를 고른다 */
export function toggledAppearance(applied: AppliedAppearance): Appearance {
  return applied === 'dark' ? 'light' : 'dark';
}

/** 사용자가 고르는 색 테마 — 목록과 기본값은 토큰 데이터에서 온다 */
export type Palette = (typeof PALETTES)[number]['id'];

export function isPalette(value: unknown): value is Palette {
  return typeof value === 'string' && PALETTES.some((palette) => palette.id === value);
}

/** 적용할 색 테마 — 모르는 값이나 고른 적 없음은 기본. 색 테마는 모양(밝음 · 어두움)을 덮지 못한다 */
export function resolvePalette(setting: unknown): Palette {
  return isPalette(setting) ? setting : (DEFAULT_PALETTE as Palette);
}
