import { useContext } from 'react';
import { ThemeContext, type ThemeValue } from './theme-provider';

/** 화면이 모양을 읽고 바꾼다 */
export function useTheme(): ThemeValue {
  const value = useContext(ThemeContext);
  if (!value) {
    throw new Error('ThemeProvider 안에서만 쓴다');
  }
  return value;
}
