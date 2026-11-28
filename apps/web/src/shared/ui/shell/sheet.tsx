import { useCallback, useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { useDismissLayer } from './dismiss-layer';

/** 같은 내용 상자를 유지하며 비모달 덮개와 모달 시트 사이를 옮긴다. */
export function Sheet({
  visible,
  modal,
  overlay,
  title,
  onClose,
  children,
  className,
  style,
  region,
  returnFocus,
}: {
  visible: boolean;
  modal: boolean;
  overlay: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
  region?: string;
  returnFocus?: HTMLElement | null;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const wasModal = useRef(false);
  const wasVisible = useRef(false);
  const restoreFocus = useCallback(() => {
    queueMicrotask(() => {
      const activePanel = document.querySelector<HTMLElement>(
        '.shell-panel-overlay[open]:not([hidden]), .shell-panel-sheet[open]:not([hidden])',
      );
      if (activePanel)
        (
          activePanel.querySelector<HTMLElement>(
            'input:not([disabled]),textarea:not([disabled]),select:not([disabled])',
          ) ??
          activePanel.querySelector<HTMLElement>('[data-panel-title]') ??
          activePanel
        ).focus({ preventScroll: true });
      else if (opener.current?.isConnected) opener.current.focus({ preventScroll: true });
    });
  }, []);
  useEffect(() => {
    const el = ref.current;
    return () => {
      if (el?.open && typeof el.close === 'function') el.close();
      restoreFocus();
    };
  }, [restoreFocus]);
  useDismissLayer(visible && overlay, onClose, modal ? 40 : 30);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (visible) {
      if (!wasVisible.current)
        opener.current =
          returnFocus ??
          (document.activeElement instanceof HTMLElement ? document.activeElement : null);
      const isModal = wasModal.current;
      if (el.open && isModal !== modal) el.close();
      if (!el.open) {
        if (modal && typeof el.showModal === 'function') el.showModal();
        else el.setAttribute('open', '');
      }
      if (overlay)
        (
          el.querySelector<HTMLElement>(
            'input:not([disabled]),textarea:not([disabled]),select:not([disabled])',
          ) ??
          el.querySelector<HTMLElement>('[data-panel-title]') ??
          el
        ).focus();
    } else if (wasVisible.current) {
      if (typeof el.close === 'function') el.close();
      else el.removeAttribute('open');
      restoreFocus();
    }
    wasVisible.current = visible;
    wasModal.current = modal;
  }, [visible, modal, overlay, restoreFocus, returnFocus]);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      aria-modal={modal && visible ? true : undefined}
      role={overlay ? 'dialog' : 'region'}
      tabIndex={-1}
      hidden={!visible}
      className={className}
      style={style}
      data-shell-region={visible ? region : undefined}
      onKeyDown={(event) => {
        if (!modal || event.key !== 'Tab') return;
        const nodes = Array.from(
          event.currentTarget.querySelectorAll<HTMLElement>(
            'button:not([disabled]),a[href],input:not([disabled]),textarea:not([disabled]),select:not([disabled]),[tabindex]:not([tabindex="-1"])',
          ),
        ).filter((el) => el.getClientRects().length > 0);
        event.preventDefault();
        const index = nodes.indexOf(document.activeElement as HTMLElement);
        const next =
          index < 0
            ? event.shiftKey
              ? nodes.length - 1
              : 0
            : (index + (event.shiftKey ? -1 : 1) + nodes.length) % nodes.length;
        (nodes[next] ?? event.currentTarget).focus();
      }}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (modal && event.target === event.currentTarget) {
          const r = event.currentTarget.getBoundingClientRect();
          if (
            event.clientX < r.left ||
            event.clientX > r.right ||
            event.clientY < r.top ||
            event.clientY > r.bottom
          )
            onClose();
        }
      }}
    >
      {children}
    </dialog>
  );
}
