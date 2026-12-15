import { layoutTokens } from '../styles/generated/layout-tokens';
import { useSyncExternalStore } from 'react';

/** 폭 구간 — 토큰의 중단점과 같은 값(최소 폭 기준) */
export const MEDIA = {
  tablet: `(min-width: ${layoutTokens.screens.tablet}px)`,
  desktop: `(min-width: ${layoutTokens.screens.desktop}px)`,
  wide: `(min-width: ${layoutTokens.screens.wide}px)`,
} as const;

/** 미디어 질의가 지금 맞는지 — 창 크기가 바뀌면 다시 그린다 */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      if (typeof window.matchMedia !== 'function') {
        return () => {};
      }
      const list = window.matchMedia(query);
      list.addEventListener('change', onChange);
      return () => list.removeEventListener('change', onChange);
    },
    () => (typeof window.matchMedia === 'function' ? window.matchMedia(query).matches : true),
    () => true,
  );
}
