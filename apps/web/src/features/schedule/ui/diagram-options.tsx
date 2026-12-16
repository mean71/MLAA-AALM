import { useId, type ReactNode } from 'react';
import { cn } from '../../../shared/lib/cn';

/** 그림 보기의 고르기 하나 — 이름 붙은 묶음 단추 꼴의 라디오(화살표 키로 옮겨 고른다). 찾기 줄 한 줄에 들도록 좁게 */
export function RadioRow<T extends string>({
  label,
  designId,
  options,
  value,
  onChange,
  bare = false,
}: {
  label: string;
  designId: string;
  options: readonly T[];
  value: T;
  onChange: (value: T) => void;
  /** 확대 묶음 안의 작은 탭처럼 — 이름은 읽기만, 테두리 없이 칸 26 */
  bare?: boolean;
}) {
  const name = useId();
  return (
    <fieldset data-design-id={designId} className="inline-flex items-center gap-1 text-sm">
      <legend className={cn('float-left mr-1 text-text-muted', bare && 'sr-only')}>{label}</legend>
      <span
        className={cn(
          'inline-flex overflow-hidden',
          bare ? 'gap-px' : 'rounded-md border border-surface-border',
        )}
      >
        {options.map((option) => (
          <label
            key={option}
            className={cn(
              'cursor-pointer',
              !bare && 'border-l border-surface-border first:border-l-0',
            )}
          >
            <input
              type="radio"
              className="peer sr-only"
              name={name}
              value={option}
              checked={value === option}
              onChange={() => onChange(option)}
            />
            <span
              className={cn(
                'inline-block whitespace-nowrap text-text-muted peer-checked:font-semibold peer-checked:text-text-strong peer-focus-visible:outline-2 peer-focus-visible:outline-focus-ring',
                bare
                  ? 'h-[var(--mlaa-size-control-sm)] rounded-sm px-2 text-md leading-[var(--mlaa-size-control-sm)] peer-checked:bg-[color-mix(in_srgb,var(--color-brand-primary)_14%,transparent)]'
                  : 'px-2 py-1 peer-checked:bg-state-selected',
              )}
            >
              {option}
            </span>
          </label>
        ))}
      </span>
    </fieldset>
  );
}

/** 켜고 끄는 단추(도구줄 · size.control.md) — 체크박스 대신 눌림 상태(aria-pressed)로 읽는다 */
export function ToggleButton({
  pressed,
  onChange,
  children,
  designId,
  title,
  disabled,
}: {
  pressed: boolean;
  onChange: (next: boolean) => void;
  children: ReactNode;
  designId: string;
  title?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      data-design-id={designId}
      aria-pressed={pressed}
      title={title}
      disabled={disabled}
      onClick={() => onChange(!pressed)}
      className={cn(
        'inline-flex h-[var(--mlaa-size-control-md)] shrink-0 items-center rounded-sm border px-2.5 text-md font-semibold whitespace-nowrap disabled:opacity-40',
        pressed
          ? 'border-brand-primary bg-[color-mix(in_srgb,var(--color-brand-primary)_14%,transparent)] text-text-strong'
          : 'border-surface-border text-text-muted hover:bg-state-hover hover:text-text-strong',
      )}
    >
      {children}
    </button>
  );
}
