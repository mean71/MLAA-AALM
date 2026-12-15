import {
  useId,
  type InputHTMLAttributes,
  type ReactNode,
  type Ref,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { cn } from '../../lib/cn';
import { t } from '../../i18n/t';
import { Icon } from '../icon/icon';

/** 칸 아래의 오류 글 — 색만으로 알리지 않고 아이콘을 함께 둔다 */
function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) {
    return null;
  }
  return (
    <p id={id} role="alert" className="flex items-center gap-1 text-md text-tone-danger-fg">
      <Icon name="alert" size="sm" />
      {message}
    </p>
  );
}

export function SelectField({
  label,
  error,
  optional,
  children,
  ...rest
}: SelectHTMLAttributes<HTMLSelectElement> & {
  label: string;
  error?: string;
  optional?: boolean;
  ref?: Ref<HTMLSelectElement>;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-md font-semibold text-text-strong">
        {label}
        {optional ? (
          <span className="ml-1 font-regular text-text-subtle">{t('field.optional')}</span>
        ) : null}
      </label>
      <select
        {...rest}
        id={id}
        aria-invalid={!!error || undefined}
        aria-describedby={error ? id + '-error' : undefined}
        className="input h-10 min-w-0 rounded-md border border-surface-border-strong bg-surface-raised px-2 text-text-strong"
      >
        {children}
      </select>
      <FieldError id={id + '-error'} message={error} />
    </div>
  );
}

export function TextareaField({
  label,
  error,
  optional,
  hint,
  ...rest
}: TextareaHTMLAttributes<HTMLTextAreaElement> & {
  label: string;
  error?: string;
  optional?: boolean;
  /** 칸 아래의 도움 글 */
  hint?: ReactNode;
  ref?: Ref<HTMLTextAreaElement>;
}) {
  const id = useId();
  const hintId = id + '-hint';
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-md font-semibold text-text-strong">
        {label}
        {optional ? (
          <span className="ml-1 font-regular text-text-subtle">{t('field.optional')}</span>
        ) : null}
      </label>
      <textarea
        {...rest}
        id={id}
        aria-invalid={!!error || undefined}
        aria-describedby={cn(hint ? hintId : null, error ? id + '-error' : null) || undefined}
        className="input rounded-md border border-surface-border-strong bg-surface-raised p-2 text-text-strong read-only:bg-state-disabled-bg read-only:text-text-muted"
      />
      {hint ? (
        <p id={hintId} className="text-md text-text-muted">
          {hint}
        </p>
      ) : null}
      <FieldError id={id + '-error'} message={error} />
    </div>
  );
}

export interface TextFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'id'> {
  label: string;
  /** 넣지 않아도 되는 칸에만 「선택」을 붙인다 — 꼭 넣는 칸에는 표시가 없다 */
  optional?: boolean;
  /** 칸 아래의 도움 글 */
  hint?: ReactNode;
  error?: string;
  /** 칸 옆에 붙는 단추(번호 받기 등) */
  action?: ReactNode;
  ref?: Ref<HTMLInputElement>;
}

/** 입력 칸 — 이름은 칸 위, 오류는 칸 아래. 글자 크기는 좁은 화면에서 확대되지 않게 16px */
export function TextField({
  label,
  optional = false,
  hint,
  error,
  action,
  className,
  ref,
  ...rest
}: TextFieldProps) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-md font-semibold text-text-strong">
        {label}
        {optional ? (
          <span className="ml-1 font-regular text-text-subtle">{t('field.optional')}</span>
        ) : null}
      </label>
      <div className="flex gap-2">
        <input
          id={id}
          ref={ref}
          aria-invalid={error ? true : undefined}
          aria-describedby={cn(hint ? hintId : null, error ? errorId : null) || undefined}
          className={cn(
            'input h-10 min-w-0 flex-1 rounded-md border bg-surface-raised px-3 text-text-strong',
            'read-only:bg-state-disabled-bg read-only:text-text-muted',
            error ? 'border-tone-danger-border' : 'border-surface-border-strong',
            className,
          )}
          {...rest}
        />
        {action}
      </div>
      {hint ? (
        <p id={hintId} className="text-md text-text-muted">
          {hint}
        </p>
      ) : null}
      <FieldError id={errorId} message={error} />
    </div>
  );
}

export interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'id' | 'type'> {
  label: ReactNode;
  hint?: ReactNode;
  error?: string;
  ref?: Ref<HTMLInputElement>;
}

/** 체크박스 — 미리 켜 두지 않는다. 오류는 그 칸 아래에 보인다 */
export function Checkbox({ label, hint, error, ref, ...rest }: CheckboxProps) {
  const id = useId();
  const errorId = `${id}-error`;
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-start gap-2">
        <input
          id={id}
          ref={ref}
          type="checkbox"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          className="checkbox mt-1 size-4 shrink-0"
          {...rest}
        />
        <label htmlFor={id} className="text-lg text-text-default">
          {label}
          {hint ? <span className="block text-md text-text-muted">{hint}</span> : null}
        </label>
      </div>
      <FieldError id={errorId} message={error} />
    </div>
  );
}
