import { useState } from 'react';

import { t } from '../../../../shared/i18n/t';
import { Button } from '../../../../shared/ui/base/button';
import { Checkbox, SelectField, TextareaField, TextField } from '../../../../shared/ui/base/field';
import type { FieldScreen, FieldValues, KindScreen } from '../model/kind-screen';

/** 칸 하나의 입력 — 형마다 맞는 입력(글 · 수 · 코드 고르기 · 여럿 고르기 · 예/아니오) */
function FieldInput({
  field,
  value,
  onChange,
  choices,
  error,
}: {
  field: FieldScreen;
  value: unknown;
  onChange: (value: unknown) => void;
  /** 다른 기록을 가리키는 칸의 고를 거리(ID → 이름) */
  choices?: ReadonlyArray<readonly [string, string]>;
  error?: string;
}) {
  const optional = !field.required;
  if (field.type === 'code' || field.type === 'id') {
    const options: ReadonlyArray<readonly [string, string]> =
      field.type === 'id' ? (choices ?? []) : (field.options ?? []).map((v) => [v, v] as const);
    return (
      <SelectField
        label={field.label}
        optional={optional}
        error={error}
        value={typeof value === 'string' ? value : ''}
        onChange={(event) => onChange(event.target.value || undefined)}
      >
        <option value="">고르기</option>
        {options.map(([id, name]) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </SelectField>
    );
  }
  if (field.type === 'code-list') {
    const picked = Array.isArray(value) ? (value as string[]) : [];
    return (
      <fieldset className="flex flex-wrap gap-3">
        <legend className="mb-1 text-md font-semibold text-text-strong">
          {field.label}
          {optional ? (
            <span className="ml-1 font-regular text-text-subtle">{t('field.optional')}</span>
          ) : null}
        </legend>
        {(field.options ?? []).map((option) => (
          <Checkbox
            key={option}
            label={option}
            checked={picked.includes(option)}
            onChange={() =>
              onChange(
                picked.includes(option)
                  ? picked.filter((item) => item !== option)
                  : [...picked, option],
              )
            }
          />
        ))}
      </fieldset>
    );
  }
  if (field.type === 'boolean') {
    return (
      <Checkbox
        label={field.label}
        checked={value === true}
        onChange={(event) => onChange(event.target.checked)}
      />
    );
  }
  if (field.type === 'integer') {
    return (
      <TextField
        label={field.label}
        optional={optional}
        error={error}
        inputMode="numeric"
        value={value === undefined || value === null ? '' : String(value)}
        onChange={(event) => {
          const text = event.target.value.trim();
          onChange(text === '' ? undefined : Number(text));
        }}
      />
    );
  }
  const Input = field.multiline ? TextareaField : TextField;
  return (
    <Input
      label={field.label}
      optional={optional}
      error={error}
      value={typeof value === 'string' ? value : ''}
      onChange={(event: { target: { value: string } }) =>
        onChange(event.target.value === '' ? undefined : event.target.value)
      }
    />
  );
}

/**
 * 종류 화면 정의로 그리는 편집 패널 — 제목과 값 묶음의 칸(줄 배열 밖). 저장은 받은 함수로(만들기 · 고치기 · 변경 요청은 부르는 쪽이 정한다). 꼭 있어야 하는 칸이
 * 비면 저장하지 않고 그 칸에 까닭을 보인다. 이미 있는 줄 배열 값은 그대로 넘긴다.
 */
export function RecordEditor({
  screen,
  title,
  initialTitle = '',
  initialValues = {},
  choices,
  submitLabel,
  onSave,
  onClose,
}: {
  screen: KindScreen;
  /** 패널 제목 */
  title: string;
  initialTitle?: string;
  initialValues?: FieldValues;
  /** 다른 기록을 가리키는 칸마다 고를 거리 */
  choices?: Record<string, ReadonlyArray<readonly [string, string]>>;
  submitLabel: string;
  onSave: (title: string, values: FieldValues) => Promise<void>;
  onClose: () => void;
}) {
  const [name, setName] = useState(initialTitle);
  const [values, setValues] = useState<FieldValues>(initialValues);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const save = async () => {
    const missing: Record<string, string> = {};
    if (!name.trim()) missing['@title'] = '이름을 적어 주세요';
    for (const field of screen.fields) {
      const value = values[field.key];
      if (field.required && (value === undefined || value === null || value === '')) {
        missing[field.key] = field.label + '을(를) 정해 주세요';
      }
    }
    setErrors(missing);
    if (Object.keys(missing).length) return;
    setBusy(true);
    setFailure(null);
    try {
      await onSave(name.trim(), values);
    } catch {
      setFailure(t('req.edit.failed'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <aside
      aria-label={title}
      className="w-full shrink-0 rounded-card border border-surface-border bg-surface-raised p-4"
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-xl font-bold text-text-strong">{title}</h2>
        <Button onClick={onClose} aria-label="편집 닫기">
          ×
        </Button>
      </div>
      <form
        noValidate
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <TextField
          label="이름"
          value={name}
          maxLength={500}
          error={errors['@title']}
          onChange={(event) => setName(event.target.value)}
        />
        {screen.fields.map((field) => (
          <FieldInput
            key={field.key}
            field={field}
            value={values[field.key]}
            choices={choices?.[field.key]}
            error={errors[field.key]}
            onChange={(value) =>
              setValues((old) => {
                const next = { ...old };
                if (value === undefined) delete next[field.key];
                else next[field.key] = value;
                return next;
              })
            }
          />
        ))}
        {failure ? (
          <p role="alert" className="text-tone-danger-fg">
            {failure}
          </p>
        ) : null}
        <div className="flex gap-2">
          <Button type="submit" variant="primary" busy={busy}>
            {submitLabel}
          </Button>
          <Button disabled={busy} onClick={onClose}>
            {t('common.cancel')}
          </Button>
        </div>
      </form>
    </aside>
  );
}
