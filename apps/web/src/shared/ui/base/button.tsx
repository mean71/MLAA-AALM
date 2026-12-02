import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cn } from '../../lib/cn';

/** 단추 종류 넷 — 색만이 아니라 바탕 · 테두리로 갈린다 */
export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'text';

const VARIANT_CLASS: Record<ButtonVariant, string> = {
  primary:
    'border border-brand-primary bg-brand-primary text-brand-on-primary hover:border-brand-primary-hover hover:bg-brand-primary-hover',
  secondary:
    'border border-surface-border-strong bg-surface-raised text-text-strong hover:bg-state-hover',
  danger:
    'border border-tone-danger-border bg-tone-danger-bg text-tone-danger-fg hover:bg-state-hover',
  text: 'border border-transparent text-text-link hover:bg-state-hover',
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  /** 보내는 중 — 다시 누르지 못하고 글이 바뀐다 */
  busy?: boolean;
  busyLabel?: string;
  /** 좁은 화면에서 가로로 꽉 차게 */
  block?: boolean;
  children: ReactNode;
}

/** 단추 모양 — 단추와 단추 모양 링크가 같이 쓴다 */
export function buttonClass(variant: ButtonVariant): string {
  return cn(
    'inline-flex h-8 items-center justify-center gap-2 rounded-md px-3 text-lg font-semibold whitespace-nowrap',
    VARIANT_CLASS[variant],
  );
}

export function Button({
  variant = 'secondary',
  busy = false,
  busyLabel,
  block = false,
  className,
  children,
  disabled,
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cn(
        buttonClass(variant),
        'disabled:cursor-not-allowed disabled:border-surface-border disabled:bg-state-disabled-bg disabled:text-state-disabled-fg',
        // 누를 수는 있으나 까닭을 읽게 꺼 둔 단추(aria-disabled)도 꺼진 모양으로
        'aria-disabled:cursor-not-allowed aria-disabled:border-surface-border aria-disabled:bg-state-disabled-bg aria-disabled:text-state-disabled-fg',
        block && 'w-full',
        className,
      )}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      {...rest}
    >
      {busy && busyLabel ? busyLabel : children}
    </button>
  );
}

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** 읽어 주는 이름 — 아이콘만 있는 단추는 꼭 있어야 한다 */
  label: string;
  children: ReactNode;
}

/** 아이콘만 있는 단추 — 누르는 크기 32px */
export function IconButton({
  label,
  className,
  children,
  type = 'button',
  ...rest
}: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={cn(
        'grid size-8 shrink-0 place-items-center rounded-md text-text-muted hover:bg-state-hover hover:text-text-strong',
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}
