import { useId } from 'react';
import { Icon } from '../icon/icon';

/** 고르는 칸 — 이름은 칸 위, 오류는 칸 아래 */
export function SelectField({
  label,
  error,
  children,
  ...rest
}: React.SelectHTMLAttributes<HTMLSelectElement> & {
  label: string;
  error?: string;
  ref?: React.Ref<HTMLSelectElement>;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-md font-semibold text-text-strong">
        {label}
      </label>
      <select
        id={id}
        aria-invalid={error ? true : undefined}
        className="input h-10 rounded-md border border-surface-border-strong bg-surface-raised px-2 text-text-strong"
        {...rest}
      >
        {children}
      </select>
      {error ? (
        <p role="alert" className="flex items-center gap-1 text-md text-tone-danger-fg">
          <Icon name="alert" size="sm" />
          {error}
        </p>
      ) : null}
    </div>
  );
}
