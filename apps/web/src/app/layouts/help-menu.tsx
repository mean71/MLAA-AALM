import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router';
import { t } from '../../shared/i18n/t';
import { IconButton } from '../../shared/ui/base/button';
import { Icon } from '../../shared/ui/icon/icon';
import { useDismissLayer } from '../../shared/ui/shell/dismiss-layer';

const LINKS = [
  { to: '/about', label: 'about.nav.features' },
  { to: '/about/tour', label: 'about.nav.tour' },
] as const;

/**
 * 소개 · 도움말 — 상단 바의 물음표 단추를 누르면 작은 창으로 서비스 설명(기능 설명 · 시연 안내)으로 가는 길을 보인다.
 * 닫힘은 계정 메뉴와 같다: Esc · 바깥 누름 · 항목 고름. 같은 탭에서 연다(공개 머리의 [내 대시보드]로 돌아온다)
 */
export function HelpMenu() {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismissLayer(open, close, 20);
  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    };
    window.addEventListener('pointerdown', onPointer);
    return () => window.removeEventListener('pointerdown', onPointer);
  }, [open]);
  return (
    <div ref={rootRef} className="relative">
      <IconButton
        label={t('help.menu.open')}
        data-design-id="PG-COM-01:b-help"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((before) => !before)}
      >
        <Icon name="help" />
      </IconButton>
      {open ? (
        <nav
          id={panelId}
          aria-label={t('help.menu.open')}
          className="absolute top-full right-0 z-dropdown mt-1 flex w-56 flex-col gap-1 rounded-card border border-surface-border bg-surface-popover p-2 shadow-panel"
        >
          {LINKS.map((link) => (
            <Link
              key={link.to}
              to={link.to}
              onClick={close}
              className="rounded-row px-2 py-1 text-lg text-text-default hover:bg-state-hover"
            >
              {t(link.label)}
            </Link>
          ))}
        </nav>
      ) : null}
    </div>
  );
}
