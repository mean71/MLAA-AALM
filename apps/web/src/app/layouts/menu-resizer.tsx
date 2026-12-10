import { useRef } from 'react';
import { t } from '../../shared/i18n/t';
import { layoutTokens } from '../../shared/styles/generated/layout-tokens';
import type { MenuState } from './menu-state';

const sizes = layoutTokens.sizes;
const STEP = sizes['space.2'];

/**
 * 왼쪽 메뉴 오른쪽 경계의 너비 조절 손잡이 — 끌기 · 두 번 누르기 · 화살표.
 * 하한과 아이콘 줄의 가운데보다 왼쪽으로 끌면 아이콘 줄로 접히고, 오른쪽으로 끌면 펴진다.
 */
export function MenuResizer({
  folded,
  current,
  range,
  menu,
  onDragging,
}: {
  folded: boolean;
  current: number;
  range: { min: number; max: number; initial: number };
  menu: Pick<MenuState, 'preview' | 'commit'>;
  onDragging: (dragging: boolean) => void;
}) {
  const drag = useRef(false);
  const icon = sizes['size.sidebar.width-icon'];
  const foldBelow = (range.min + icon) / 2;
  // 기본 너비와 같으면 남기지 않는다(null)
  const widthOf = (value: number) => (value === range.initial ? null : value);
  const apply = (next: { width?: number; folded: boolean }) => {
    menu.preview({
      folded: next.folded,
      ...(next.width === undefined ? {} : { width: widthOf(next.width) }),
    });
  };
  const place = (clientX: number, element: HTMLElement) => {
    const left = element.offsetParent?.getBoundingClientRect().left ?? 0;
    const x = clientX - left;
    if (x < foldBelow) apply({ folded: true });
    else apply({ folded: false, width: Math.min(Math.max(Math.round(x), range.min), range.max) });
  };
  const keyboard = (key: string) => {
    if (key === 'ArrowRight') {
      if (folded) apply({ folded: false, width: range.min });
      else apply({ folded: false, width: Math.min(current + STEP, range.max) });
    } else if (key === 'ArrowLeft') {
      if (folded) return false;
      if (current <= range.min) apply({ folded: true });
      else apply({ folded: false, width: Math.max(current - STEP, range.min) });
    } else if (key === 'Home') apply({ folded: false, width: range.min });
    else if (key === 'End') apply({ folded: false, width: range.max });
    else if (key === 'Enter') apply({ folded: false, width: range.initial });
    else return false;
    return true;
  };
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={t('shell.nav.resize')}
      aria-valuemin={icon}
      aria-valuemax={range.max}
      aria-valuenow={folded ? icon : current}
      aria-valuetext={
        folded ? t('shell.nav.resize.folded') : t('shell.nav.resize.value', { px: current })
      }
      tabIndex={0}
      className="shell-menu-resize"
      onKeyDown={(event) => {
        if (!keyboard(event.key)) return;
        event.preventDefault();
        menu.commit();
      }}
      onDoubleClick={() => {
        apply({ folded: false, width: range.initial });
        menu.commit();
      }}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        drag.current = true;
        onDragging(true);
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={(event) => {
        if (drag.current) place(event.clientX, event.currentTarget);
      }}
      onPointerUp={() => {
        if (!drag.current) return;
        drag.current = false;
        onDragging(false);
        menu.commit();
      }}
      onPointerCancel={() => {
        if (!drag.current) return;
        drag.current = false;
        onDragging(false);
        menu.commit();
      }}
    />
  );
}
