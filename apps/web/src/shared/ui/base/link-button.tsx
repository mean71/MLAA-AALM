import type { ReactNode } from 'react';
import { Link, type LinkProps } from 'react-router';
import { cn } from '../../lib/cn';
import { buttonClass, type ButtonVariant } from './button';

/** 단추 모양 링크 — 다른 화면으로 가는 행위. 누르는 크기 · 모양은 단추와 같다 */
export function LinkButton({
  variant = 'secondary',
  size = 'md',
  className,
  children,
  ...rest
}: LinkProps & { variant?: ButtonVariant; size?: 'md' | 'lg'; children: ReactNode }) {
  return (
    <Link
      className={cn(buttonClass(variant), size === 'lg' && 'h-10 px-4 text-xl', className)}
      {...rest}
    >
      {children}
    </Link>
  );
}
