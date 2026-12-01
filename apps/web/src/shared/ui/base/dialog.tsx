import { useDismissLayer } from '../shell/dismiss-layer';
import { useCallback, useEffect, useId, useRef, type ReactNode } from 'react';

export interface DialogProps {
  open: boolean;
  title: string;
  /** Esc로 닫을 수 있는가 — 꼭 답해야 하는 덮개는 false */
  dismissible?: boolean;
  onClose?: () => void;
  children: ReactNode;
  /** 아래 단추 줄 */
  actions?: ReactNode;
  /** 제목에 다는 화면 설계 항목 ID(「화면 ID:항목 ID」) */
  titleDesignId?: string;
}

/** 대화 상자 — 브라우저의 모달 대화 상자를 쓴다(초점 가둠 · 뒤 화면 막음) */
export function Dialog({
  open,
  title,
  dismissible = true,
  onClose,
  children,
  actions,
  titleDesignId,
}: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  const dismiss = useCallback(() => {
    if (dismissible) {
      if (typeof ref.current?.close === 'function') ref.current.close();
      else onClose?.();
    }
  }, [dismissible, onClose]);
  useDismissLayer(open, dismiss, 50);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) {
      return;
    }
    if (open && !dialog.open) {
      // 시험 환경(jsdom)에는 showModal이 없을 수 있다 — 그때는 속성으로 연다
      if (typeof dialog.showModal === 'function') {
        dialog.showModal();
      } else {
        dialog.setAttribute('open', '');
      }
    }
    if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  if (!open) {
    return null;
  }
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      className="dialog m-auto rounded-panel border border-surface-border bg-surface-popover p-6 text-text-default shadow-lg"
      onCancel={(event) => {
        if (!dismissible) {
          event.preventDefault();
        }
      }}
      onClose={onClose}
    >
      <h2
        id={titleId}
        data-design-id={titleDesignId}
        className="text-xl font-bold text-text-strong"
      >
        {title}
      </h2>
      <div className="mt-2 text-lg leading-body text-text-default">{children}</div>
      {actions ? <div className="mt-6 flex flex-wrap justify-end gap-2">{actions}</div> : null}
    </dialog>
  );
}
