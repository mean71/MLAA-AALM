import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useLegalDocument } from '../../features/foundation/public';
import { t } from '../../shared/i18n/t';
import { IconButton } from '../../shared/ui/base/button';
import { Icon } from '../../shared/ui/icon/icon';
import { useDismissLayer } from '../../shared/ui/shell/dismiss-layer';

const LINKS = [
  { to: '/about', label: 'about.nav.features', designId: 'PG-COM-14:l-about' },
  { to: '/about/tour', label: 'about.nav.tour', designId: undefined },
] as const;

/** 서비스 상태 — 운영 고지에 주소가 있을 때만(공개 바닥과 같은 조회). 작은 창을 열 때 읽는다 */
function StatusLink() {
  const statusUrl = useLegalDocument('운영 고지').data?.status_page_url;
  if (!statusUrl) return null;
  return (
    <a
      data-design-id="PG-COM-14:l-status"
      href={statusUrl}
      target="_blank"
      rel="noreferrer"
      className="inline-flex items-center gap-1 rounded-row px-2 py-1 text-lg text-text-default hover:bg-state-hover"
    >
      {t('publicFoot.status')}
      <Icon name="external" size="sm" />
      <span className="sr-only">{t('common.newWindow')}</span>
    </a>
  );
}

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
              data-design-id={link.designId}
              to={link.to}
              onClick={close}
              className="rounded-row px-2 py-1 text-lg text-text-default hover:bg-state-hover"
            >
              {t(link.label)}
            </Link>
          ))}
          <StatusLink />
          <Link
            data-design-id="PG-COM-14:l-terms"
            to="/terms"
            onClick={close}
            className="rounded-row px-2 py-1 text-lg text-text-default hover:bg-state-hover"
          >
            {t('publicFoot.terms')}
          </Link>
          <Link
            data-design-id="PG-COM-14:l-privacy"
            to="/privacy"
            onClick={close}
            className="rounded-row px-2 py-1 text-lg text-text-default hover:bg-state-hover"
          >
            {t('publicFoot.privacy')}
          </Link>
        </nav>
      ) : null}
    </div>
  );
}
