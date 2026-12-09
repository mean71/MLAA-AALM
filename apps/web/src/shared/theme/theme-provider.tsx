import { createContext, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  DEFAULT_APPEARANCE,
  isAppearance,
  resolveAppearance,
  type Appearance,
  type AppliedAppearance,
} from './theme-resolver';

/** 브라우저에 두는 것은 화면 취향뿐이다 — 서버 상태는 두지 않는다 */
const STORAGE_KEY = 'mlaa.appearance';
const DARK_QUERY = '(prefers-color-scheme: dark)';

export interface ThemeValue {
  /** 사용자가 고른 값 */
  appearance: Appearance;
  /** 지금 화면에 걸린 모양 */
  applied: AppliedAppearance;
  setAppearance: (next: Appearance) => void;
}

export const ThemeContext = createContext<ThemeValue | null>(null);

function readStored(): Appearance {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    return isAppearance(stored) ? stored : DEFAULT_APPEARANCE;
  } catch {
    return DEFAULT_APPEARANCE;
  }
}

function devicePrefersDark(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia(DARK_QUERY).matches;
}

/** 적용 모양을 문서 뿌리의 클래스로 건다 — 값은 토큰 CSS가 가진다 */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const [appearance, setStored] = useState<Appearance>(readStored);
  const [deviceDark, setDeviceDark] = useState<boolean>(devicePrefersDark);

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') {
      return;
    }
    const query = window.matchMedia(DARK_QUERY);
    const onChange = (event: MediaQueryListEvent) => setDeviceDark(event.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);

  const applied = resolveAppearance(appearance, deviceDark);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', applied === 'dark');
    document.documentElement.style.colorScheme = applied;
  }, [applied]);

  const setAppearance = useCallback((next: Appearance) => {
    setStored(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // 저장하지 못해도 이번 화면에서는 바뀐다
    }
  }, []);

  const value = useMemo(
    () => ({ appearance, applied, setAppearance }),
    [appearance, applied, setAppearance],
  );
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}
