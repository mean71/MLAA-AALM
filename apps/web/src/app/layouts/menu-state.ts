import { useCallback, useEffect, useRef, useState } from 'react';
import { layoutTokens } from '../../shared/styles/generated/layout-tokens';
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

/** 정한 펼친 너비 — 이 브라우저에만 남긴다(기본값이면 지운다). 구간과 무관하게 하나다 */
const WIDTH_KEY = 'mlaa.menu.width';

/** 남은 값이 범위를 벗어나면 버린다 */
function readWidth(): number | null {
  try {
    const value = Number(window.localStorage.getItem(WIDTH_KEY));
    const { min, max } = menuWidthBounds();
    return Number.isInteger(value) && value >= min && value <= max ? value : null;
  } catch {
    return null;
  }
}

function menuWidthBounds() {
  const sizes = layoutTokens.sizes;
  return { min: sizes['size.sidebar.width-min'], max: sizes['size.sidebar.width-max'] };
}

function readCollapsed(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export type MenuState = {
  mode: MenuMode;
  toggle: () => void;
  closeDrawer: () => void;
  /** 정해 둔 펼친 너비(없으면 기본) */
  width: number | null;
  /** 끄는 동안 값만 바꾼다 — 남기지 않는다 */
  preview: (next: { width?: number | null; folded?: boolean }) => void;
  /** 지금 값을 이 브라우저에 남긴다 */
  commit: () => void;
};

export function useMenuState(): MenuState {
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
  const [width, setWidth] = useState<number | null>(readWidth);

  // 끄는 동안과 남기는 순간 사이에 다시 그리기를 기다리지 않도록 최신 값을 바로 쥔다
  const latest = useRef({ width, collapsedOnDesktop, openedOnTablet, band });
  latest.current = { width, collapsedOnDesktop, openedOnTablet, band };
  const preview = useCallback(
    (next: { width?: number | null; folded?: boolean }) => {
      if (next.width !== undefined) {
        latest.current.width = next.width;
        setWidth(next.width);
      }
      if (next.folded === undefined) return;
      if (band === 'desktop') {
        latest.current.collapsedOnDesktop = next.folded;
        setCollapsed(next.folded);
      } else if (band === 'tablet') {
        latest.current.openedOnTablet = !next.folded;
        setOpenedOnTablet(!next.folded);
      }
    },
    [band],
  );
  const commit = useCallback(() => {
    const now = latest.current;
    try {
      if (now.width === null) window.localStorage.removeItem(WIDTH_KEY);
      else window.localStorage.setItem(WIDTH_KEY, String(now.width));
      if (now.band === 'desktop')
        window.localStorage.setItem(STORAGE_KEY, now.collapsedOnDesktop ? '1' : '0');
      else if (now.band === 'tablet')
        window.localStorage.setItem('mlaa.menu.tablet.open', now.openedOnTablet ? '1' : '0');
    } catch {
      // 남기지 못해도 이번 화면에서는 바뀐다
    }
  }, []);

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
    width,
    preview,
    commit,
  };
}
