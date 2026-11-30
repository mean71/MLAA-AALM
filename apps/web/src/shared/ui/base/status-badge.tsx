import type { ReactNode } from 'react';
import { cn } from '../../lib/cn';

/** 상태 표지의 톤 — 색만이 아니라 글로 상태를 말한다 */
export type StatusTone = 'neutral' | 'info' | 'progress' | 'success' | 'warning' | 'danger';

const TONE_CLASS: Record<StatusTone, string> = {
  neutral: 'bg-tone-neutral-bg text-tone-neutral-fg',
  info: 'bg-tone-info-bg text-tone-info-fg',
  progress: 'bg-tone-progress-bg text-tone-progress-fg',
  success: 'bg-tone-success-bg text-tone-success-fg',
  warning: 'bg-tone-warning-bg text-tone-warning-fg',
  danger: 'bg-tone-danger-bg text-tone-danger-fg',
};

/** 상태 표지 — 톤 바탕 + 글(+ 아이콘). 둥근 끝, 작은 글, 보통 굵기 */
export function StatusBadge({
  tone,
  icon,
  children,
}: {
  tone: StatusTone;
  icon?: ReactNode;
  children: ReactNode;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2 text-sm font-medium whitespace-nowrap',
        TONE_CLASS[tone],
      )}
    >
      {icon}
      {children}
    </span>
  );
}
