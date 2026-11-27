/** 사용자가 고르는 모양 — 기본값은 기기 따름 */
export type Appearance = 'light' | 'dark' | 'system';

/** 문서 뿌리에 걸리는 모양 */
export type AppliedAppearance = 'light' | 'dark';

export const APPEARANCES: readonly Appearance[] = ['light', 'dark', 'system'];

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
