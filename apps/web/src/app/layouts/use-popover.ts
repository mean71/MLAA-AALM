import { useCallback, useEffect, useRef, useState } from 'react';
import { useDismissLayer } from '../../shared/ui/shell/dismiss-layer';

/** 누른 것 옆의 작은 창 — Esc · 바깥 누름으로 닫힌다. Esc로 닫으면 초점이 연 단추로 돌아간다 */
export function usePopover(priority = 20) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  const dismiss = useCallback(() => {
    setOpen(false);
    // 창을 연 단추는 감싼 자리의 첫 단추다
    rootRef.current?.querySelector('button')?.focus();
  }, []);
  useDismissLayer(open, dismiss, priority);
  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    };
    window.addEventListener('pointerdown', onPointer);
    return () => window.removeEventListener('pointerdown', onPointer);
  }, [open]);
  return { open, setOpen, close, rootRef };
}
