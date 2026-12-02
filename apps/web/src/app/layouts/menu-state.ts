import { useCallback, useEffect, useState } from 'react';
import { MEDIA, useMediaQuery } from '../../shared/hooks/use-media-query';

/**
 * 왼쪽 메뉴의 모양
 * - open: 펼친 메뉴가 본문 옆에 놓인다
 * - rail: 아이콘 줄만 남고 본문이 넓어진다
 * - hidden: 보이지 않는다(휴대폰 — 메뉴 단추로 서랍을 연다)
 * - drawer: 본문 위에 서랍으로 열렸다(휴대폰에서만)
 */
export type MenuMode = 'open' | 'rail' | 'hidden' | 'drawer';

export type WidthBand = 'phone' | 'tablet' | 'desktop';

/** 넓은 구간에서 둔 상태 — 이 기기(브라우저)에 기억한다. 화면 취향일 뿐 서버 상태가 아니다 */
const STORAGE_KEY = 'mlaa.menu.collapsed';

/**
 * 폭 구간과 사용자가 둔 상태에서 메뉴 모양을 고른다.
 * - PC: 기억한 상태대로(처음에는 펼침)
 * - 태블릿: 처음에는 아이콘 줄, 펴면 본문 옆에 놓인다(이 기기에 기억한다)
 * - 휴대폰: 숨김, 열면 서랍
 */
export function menuMode(
  band: WidthBand,
  state: { collapsedOnDesktop: boolean; openedOnTablet: boolean; drawerOpen: boolean },
): MenuMode {
  if (band === 'desktop') {
    return state.collapsedOnDesktop ? 'rail' : 'open';
  }
  if (band === 'tablet') {
    return state.openedOnTablet ? 'open' : 'rail';
  }
  return state.drawerOpen ? 'drawer' : 'hidden';
}

function readCollapsed(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function useMenuState(): { mode: MenuMode; toggle: () => void; closeDrawer: () => void } {
  const isDesktop = useMediaQuery(MEDIA.desktop);
  const isTablet = useMediaQuery(MEDIA.tablet);
  const band: WidthBand = isDesktop ? 'desktop' : isTablet ? 'tablet' : 'phone';

  const [collapsedOnDesktop, setCollapsed] = useState<boolean>(readCollapsed);
  const [openedOnTablet, setOpenedOnTablet] = useState(() => {
    try {
      return localStorage.getItem('mlaa.menu.tablet.open') === '1';
    } catch {
      return false;
    }
  });
  const [drawerOpen, setDrawerOpen] = useState(false);

  const toggle = useCallback(() => {
    if (band === 'desktop') {
      setCollapsed((before) => {
        const next = !before;
        try {
          window.localStorage.setItem(STORAGE_KEY, next ? '1' : '0');
        } catch {
          // 기억하지 못해도 이번 화면에서는 바뀐다
        }
        return next;
      });
    } else if (band === 'tablet') {
      setOpenedOnTablet((before) => {
        const next = !before;
        try {
          localStorage.setItem('mlaa.menu.tablet.open', next ? '1' : '0');
        } catch {
          /* 이번 선택 유지 */
        }
        return next;
      });
    } else {
      setDrawerOpen((before) => !before);
    }
  }, [band]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey && event.key.toLowerCase() === 'b') {
        event.preventDefault();
        toggle();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggle]);
  const closeDrawer = useCallback(() => setDrawerOpen(false), []);

  return {
    mode: menuMode(band, { collapsedOnDesktop, openedOnTablet, drawerOpen }),
    toggle,
    closeDrawer,
  };
}
