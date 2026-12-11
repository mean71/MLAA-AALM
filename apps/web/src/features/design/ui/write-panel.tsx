import { useEffect, useId, useRef, useState } from 'react';

import { HttpError } from '../../../shared/api/http-error';
import { problemShape } from '../../../shared/api/problem-display';
import type { RecordView } from '../../../shared/api/generated/types.gen';
import { t } from '../../../shared/i18n/t';
import { Button } from '../../../shared/ui/base/button';
import { Checkbox, SelectField, TextareaField, TextField } from '../../../shared/ui/base/field';
import { RecordConflict } from '../../foundation/records';
import type { FieldValues, KindScreen } from '../../foundation/records';
import { conflictRows, reapply, TITLE_KEY, type RecordSnapshot } from '../../foundation/records';
import { needsRequest, type WriteMore } from '../api/screen-writes';
import type { Errors } from '../model/screen-write';

export interface PanelField {
  key: string;
  label: string;
  input: 'text' | 'textarea' | 'select' | 'radio' | 'check';
  options?: ReadonlyArray<readonly [string, string]>;
  /** 글 칸에 곁들이는 고를 거리 — 목록에 없는 값도 적을 수 있다 */
  suggestions?: readonly string[];
  optional?: boolean;
  max?: number;
  hint?: string;
  designId?: string;
}

/** 고치는 자리 — 어느 기록의 어느 값을 고치는가 */
export interface PanelBase {
  /** 아직 만들지 않았으면 없다 */
  record: RecordView | undefined;
  values: FieldValues;
}

const snapshot = (values: FieldValues): RecordSnapshot => {
  const { [TITLE_KEY]: title, ...rest } = values;
  return { title: typeof title === 'string' ? title : '', values: rest };
};

const merged = (value: RecordSnapshot, withTitle: boolean): FieldValues =>
  withTitle ? { ...value.values, [TITLE_KEY]: value.title } : value.values;

/**
 * 화면 설계의 쓰기 옆 패널 — 칸 · 검사 · 버리기 확인 · 저장 충돌(내가 연 판 · 지금 판 · 내가 적은 것).
 * 승인된 적이 있는 기록이면 저장 대신 변경 요청으로 올린다. 꼭 있어야 하는 칸은 표시하지 않고 선택 칸에만 「선택」.
 */
export function WritePanel({
  title,
  base: initial,
  fields,
  derive,
  check,
  onSave,
  readLatest,
  onClose,
  designIds,
}: {
  title: string;
  base: PanelBase;
  fields: (values: FieldValues) => readonly PanelField[];
  /** 칸 하나를 바꿨을 때 함께 바뀌는 칸 */
  derive?: (key: string, values: FieldValues) => FieldValues;
  check: (values: FieldValues, record: RecordView | undefined) => Errors | Promise<Errors>;
  onSave: (values: FieldValues, base: PanelBase, more: WriteMore) => Promise<void>;
  /** 저장 충돌 때 지금 판의 같은 자리를 읽는다. 그 자리가 사라졌으면 null */
  readLatest?: () => Promise<PanelBase | null>;
  onClose: () => void;
  designIds?: { title?: string; save?: string; cancel?: string };
}) {
  const [base, setBase] = useState(initial);
  const [draft, setDraft] = useState<FieldValues>(initial.values);
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [theirs, setTheirs] = useState<PanelBase | null>(null);
  const [asking, setAsking] = useState(false);
  const requestKey = useRef<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const radios = useId();
  const dirty = JSON.stringify(draft) !== JSON.stringify(base.values);
  const proposing = needsRequest(base.record);

  useEffect(() => heading.current?.focus(), []);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const set = (key: string, value: unknown) => {
    requestKey.current = null;
    let next: FieldValues = { ...draft, [key]: value };
    if (derive) next = derive(key, next);
    setDraft(next);
    if (errors[key])
      setErrors((old) => Object.fromEntries(Object.entries(old).filter(([name]) => name !== key)));
  };

  const shown = fields(draft);
  const withTitle = shown.some((field) => field.key === TITLE_KEY);
  const compare: KindScreen = {
    kind: '',
    noun: '',
    fields: shown
      .filter((field) => field.key !== TITLE_KEY)
      .map((field) => ({ key: field.key, label: field.label, type: 'text' as const })),
    peekFields: [],
    detailFields: [],
    lineArrays: [],
  };

  const save = async () => {
    setBusy(true);
    setFailure(null);
    try {
      const found = await check(draft, base.record);
      setErrors(found);
      if (Object.keys(found).length) return;
      if (proposing && !dirty) {
        setFailure('바뀐 것이 없습니다');
        return;
      }
      requestKey.current ??= crypto.randomUUID();
      await onSave(draft, base, { requestKey: requestKey.current, reason });
    } catch (error) {
      const shape = error instanceof HttpError ? problemShape(error) : null;
      if (error instanceof HttpError && error.status !== 0) requestKey.current = null;
      if (shape === 'stale-version' && readLatest) {
        try {
          const latest = await readLatest();
          if (latest) setTheirs(latest);
          else
            setFailure(
              '그 사이 다른 사람이 이 줄을 지웠습니다 — 적은 값은 남아 있습니다. 옮겨 적은 뒤 닫아 주세요',
            );
        } catch {
          setFailure('그 사이 다른 저장이 있었는데 지금 판을 읽지 못했습니다 — 다시 시도해 주세요');
        }
        return;
      }
      setFailure(
        shape === 'action-blocked'
          ? '이 기록을 쓸 권한이 없습니다'
          : error instanceof HttpError && error.detail
            ? error.detail
            : '저장하지 못했습니다 — 적은 값은 그대로 있습니다',
      );
    } finally {
      setBusy(false);
    }
  };

  const close = () => {
    if (dirty && !asking) setAsking(true);
    else onClose();
  };

  return (
    <aside
      aria-label={title}
      className="sticky top-0 max-h-[calc(100dvh-7rem)] w-full shrink-0 overflow-y-auto rounded-card border border-surface-border bg-surface-raised p-4"
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2
          data-design-id={designIds?.title}
          ref={heading}
          tabIndex={-1}
          className="text-xl font-bold text-text-strong outline-none"
        >
          {title}
        </h2>
        <Button onClick={close} aria-label="편집 닫기">
          ×
        </Button>
      </div>
      {proposing ? (
        <p className="mb-2 text-md text-text-muted">
          승인본이 있어 바로 고치지 않고 변경 요청으로 올립니다
        </p>
      ) : null}
      {theirs ? (
        <RecordConflict
          rows={conflictRows(
            compare,
            snapshot(base.values),
            snapshot(theirs.values),
            snapshot(draft),
          )}
          baseVersion={base.record?.version ?? 0}
          theirsVersion={theirs.record?.version ?? 0}
          onReload={() => {
            setBase(theirs);
            setDraft(theirs.values);
            setTheirs(null);
            setErrors({});
          }}
          onReapply={() => {
            setDraft(
              merged(
                reapply(compare, snapshot(base.values), snapshot(theirs.values), snapshot(draft)),
                withTitle,
              ),
            );
            setBase(theirs);
            setTheirs(null);
            requestKey.current = null;
          }}
        />
      ) : null}
      <form
        noValidate
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        {shown.map((field) => {
          const value = typeof draft[field.key] === 'string' ? (draft[field.key] as string) : '';
          const common = {
            label: field.label,
            optional: field.optional,
            error: errors[field.key],
            'data-design-id': field.designId,
          };
          if (field.input === 'select')
            return (
              <SelectField
                key={field.key}
                {...common}
                value={value}
                onChange={(event) => set(field.key, event.target.value)}
              >
                <option value="">고르기</option>
                {field.options?.map(([id, name]) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </SelectField>
            );
          if (field.input === 'radio')
            return (
              <fieldset key={field.key} data-design-id={field.designId} className="flex flex-col">
                <legend className="mb-1 text-md font-semibold text-text-strong">
                  {field.label}
                </legend>
                <div className="flex flex-wrap gap-3">
                  {field.options?.map(([id, name]) => (
                    <label key={id} className="flex items-center gap-1.5 text-md">
                      <input
                        type="radio"
                        name={radios + field.key}
                        checked={value === id}
                        onChange={() => set(field.key, id)}
                      />
                      {name}
                    </label>
                  ))}
                </div>
                {errors[field.key] ? (
                  <p role="alert" className="text-md text-tone-danger-fg">
                    {errors[field.key]}
                  </p>
                ) : null}
              </fieldset>
            );
          if (field.input === 'check')
            return (
              <Checkbox
                key={field.key}
                data-design-id={field.designId}
                label={field.label}
                checked={draft[field.key] === true}
                onChange={(event) => set(field.key, event.target.checked)}
              />
            );
          if (field.input === 'textarea')
            return (
              <TextareaField
                key={field.key}
                {...common}
                maxLength={field.max}
                value={value}
                onChange={(event) => set(field.key, event.target.value)}
              />
            );
          const list = field.suggestions ? radios + field.key : undefined;
          return (
            <div key={field.key}>
              <TextField
                {...common}
                hint={field.hint}
                maxLength={field.max}
                list={list}
                value={value}
                onChange={(event) => set(field.key, event.target.value)}
              />
              {list ? (
                <datalist id={list}>
                  {field.suggestions?.map((item) => (
                    <option key={item} value={item} />
                  ))}
                </datalist>
              ) : null}
            </div>
          );
        })}
        {proposing ? (
          <TextareaField
            label="바꾸는 이유"
            optional
            value={reason}
            onChange={(event) => {
              requestKey.current = null;
              setReason(event.target.value);
            }}
          />
        ) : null}
        {failure ? (
          <p role="alert" className="text-tone-danger-fg">
            {failure}
          </p>
        ) : null}
        {asking ? (
          <div
            role="group"
            aria-label="적은 것을 버릴까요"
            className="flex flex-col gap-2 rounded-lg border border-tone-warning-border bg-tone-warning-bg p-3"
          >
            <p className="text-md font-semibold text-text-strong">
              바뀐 것이 있습니다 — 적은 것을 버리고 닫을까요?
            </p>
            <div className="flex gap-2">
              <Button variant="danger" onClick={onClose}>
                버리고 닫기
              </Button>
              <Button onClick={() => setAsking(false)}>계속 쓰기</Button>
            </div>
          </div>
        ) : null}
        <div className="flex gap-2">
          <Button
            data-design-id={proposing ? 'PG-DSN-12:b-cr' : designIds?.save}
            type="submit"
            variant="primary"
            busy={busy}
            disabled={!!theirs}
          >
            {proposing ? '변경 요청으로 올리기' : base.record ? '저장' : '만들기'}
          </Button>
          <Button data-design-id={designIds?.cancel} disabled={busy} onClick={close}>
            {t('common.cancel')}
          </Button>
        </div>
      </form>
    </aside>
  );
}
