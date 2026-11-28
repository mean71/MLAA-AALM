import type { ReactNode } from 'react';
import { Button } from '../base/button';
import { Sheet } from './sheet';
export function SidePanel({
  title,
  visible,
  mode,
  width,
  kind,
  onClose,
  children,
  actions,
  opener,
}: {
  title: string;
  visible: boolean;
  mode: 'absent' | 'docked' | 'overlay' | 'sheet';
  width: number;
  kind: 'side' | 'agent';
  onClose: () => void;
  children?: ReactNode;
  actions?: ReactNode;
  opener?: HTMLElement | null;
}) {
  return (
    <Sheet
      visible={visible}
      modal={mode === 'sheet'}
      overlay={mode !== 'docked'}
      title={title}
      onClose={onClose}
      region={kind}
      returnFocus={opener}
      className={'shell-panel shell-panel-' + mode}
      style={{ width, gridColumn: mode === 'docked' ? (kind === 'side' ? 3 : 4) : '1 / -1' }}
    >
      <header className="flex flex-wrap items-center gap-2 border-b border-surface-border p-3">
        <h2 tabIndex={-1} data-panel-title className="min-w-0 flex-1 font-bold">
          {title}
        </h2>
        {actions}
        <Button aria-label={title + ' 닫기'} onClick={onClose}>
          닫기
        </Button>
      </header>
      <div className="shell-panel-content p-4">{children}</div>
    </Sheet>
  );
}
