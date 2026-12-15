import { useEffect, useRef, useState, type ReactNode } from 'react';

import { HttpError } from '../../../../shared/api/http-error';
import { problemShape } from '../../../../shared/api/problem-display';
import { t } from '../../../../shared/i18n/t';
import { Button } from '../../../../shared/ui/base/button';
import { Checkbox, SelectField, TextareaField, TextField } from '../../../../shared/ui/base/field';
import type {
  FieldScreen,
  FieldValues,
  KindScreen,
  LineArrayScreen,
  LineValues,
} from '../model/kind-screen';
import {
  BODY_KEY,
  changedKeys,
  checkDraft,
  conflictRows,
  fieldOfPath,
  reapply,
  snapshotOf,
  TITLE_KEY,
  type RecordSnapshot,
} from '../model/record-draft';
import { RecordConflict } from './record-conflict';

type Choices = ReadonlyArray<readonly [string, string]>;

/** 칸 하나의 입력을 화면이 대신 그릴 때 받는 것 — 지금 값 · 바꾸기 · 그 칸의 오류 글 */
export interface FieldInputProps {
  field: FieldScreen;
  value: unknown;
  onChange: (value: unknown) => void;
  error?: string;
}

/** 칸 하나의 입력 — 형마다 맞는 입력(글 · 수 · 날짜 · 코드 고르기 · 여럿 고르기 · 예/아니오) */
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
  choices?: Choices;
  error?: string;
}) {
  const optional = !field.required;
  if (field.type === 'code' || field.type === 'id') {
    const options: Choices =
      field.type === 'id' ? (choices ?? []) : (field.options ?? []).map((v) => [v, v] as const);
    return (
      <SelectField
        data-design-id={field.designId}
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
      <fieldset data-design-id={field.designId} className="flex flex-wrap gap-3">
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
        data-design-id={field.designId}
        label={field.label}
        checked={value === true}
        onChange={(event) => onChange(event.target.checked)}
      />
    );
  }
  if (field.type === 'integer') {
    return (
      <TextField
        data-design-id={field.designId}
        label={field.label}
        optional={optional}
        hint={field.hint}
        error={error}
        inputMode="numeric"
        value={value === undefined || value === null ? '' : String(value)}
        onChange={(event) => {
          const text = event.target.value.trim();
          onChange(text === '' ? undefined : /^-?\d+$/.test(text) ? Number(text) : text);
        }}
      />
    );
  }
  if (field.type === 'date') {
    return (
      <TextField
        data-design-id={field.designId}
        label={field.label}
        optional={optional}
        hint={field.hint}
        error={error}
        type="date"
        value={typeof value === 'string' ? value : ''}
        onChange={(event) => onChange(event.target.value || undefined)}
      />
    );
  }
  if (field.multiline) {
    return (
      <TextareaField
        data-design-id={field.designId}
        label={field.label}
        optional={optional}
        error={error}
        maxLength={field.max}
        value={typeof value === 'string' ? value : ''}
        onChange={(event) => onChange(event.target.value === '' ? undefined : event.target.value)}
      />
    );
  }
  return (
    <TextField
      data-design-id={field.designId}
      label={field.label}
      optional={optional}
      hint={field.hint}
      error={error}
      maxLength={field.max}
      value={typeof value === 'string' ? value : ''}
      onChange={(event) => onChange(event.target.value === '' ? undefined : event.target.value)}
    />
  );
}

/**
 * 다른 기록을 고르는 줄 배열 — 고른 것마다 줄 하나(있던 줄은 줄 ID 그대로, 새 줄은 임시 열쇠).
 * 고를 거리가 많아도 한 번에 보이는 것은 앞 50개 — 더 많으면 찾아 좁힌다.
 */
function LinePicker({
  array,
  lines,
  choices,
  onChange,
  error,
}: {
  array: LineArrayScreen & { pick: NonNullable<LineArrayScreen['pick']> };
  lines: readonly LineValues[];
  choices: Choices;
  onChange: (lines: LineValues[]) => void;
  error?: string;
}) {
  const [find, setFind] = useState('');
  const key = array.pick.field;
  const order = lines.map((line) => String(line[key] ?? ''));
  const picked = new Set(order);
  const { required, ordered, designId } = array.pick;
  const shown = choices
    .filter(([id, name]) => picked.has(id) || name.toLowerCase().includes(find.toLowerCase()))
    .slice(0, 50);
  return (
    <fieldset data-design-id={designId} className="flex flex-col gap-2">
      <legend className="mb-1 text-md font-semibold text-text-strong">
        {array.label}
        {required ? null : (
          <span className="ml-1 font-regular text-text-subtle">{t('field.optional')}</span>
        )}
        <span className="ml-2 font-regular text-text-muted">고름 {picked.size}</span>
      </legend>
      {choices.length > 10 ? (
        <TextField
          label={array.label + ' 찾기'}
          value={find}
          onChange={(event) => setFind(event.target.value)}
        />
      ) : null}
      {choices.length ? (
        <div className="flex max-h-60 flex-col gap-1 overflow-y-auto">
          {shown.map(([id, name]) => (
            <Checkbox
              key={id}
              label={ordered && picked.has(id) ? `${name} — ${order.indexOf(id) + 1}번째` : name}
              checked={picked.has(id)}
              onChange={() =>
                onChange(
                  picked.has(id)
                    ? lines.filter((line) => String(line[key]) !== id)
                    : [...lines, { [key]: id, client_line_key: 'k-' + id }],
                )
              }
            />
          ))}
        </div>
      ) : (
        <p className="text-md text-text-muted">{array.emptyText}</p>
      )}
      {ordered && choices.length ? (
        <p className="text-md text-text-muted">고른 차례가 순서가 됩니다</p>
      ) : null}
      {error ? (
        <p role="alert" className="text-md text-tone-danger-fg">
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}

/** 저장 충돌의 상태 — 내가 연 판과 그 사이 서버 판 */
interface Conflict {
  base: RecordSnapshot;
  theirs: RecordSnapshot;
  theirsVersion: number;
}

/** 저장에 함께 넘기는 것 — 설명과 내가 연 버전(고치기일 때) */
export interface SaveMore {
  description?: string;
  baseVersion?: number;
  /** 고치기 전의 모습(바뀐 칸만 보내는 데 쓴다) */
  before: RecordSnapshot;
  /** 요청 번호 — 같은 저장을 다시 보내면 같은 값(값을 고치면 새 값) */
  requestKey: string;
}

/**
 * 종류 화면 정의로 그리는 편집 패널(옆 패널) — 제목 · (설명) · 값 묶음의 칸 · 다른 기록을 고르는 줄 배열.
 * - 칸 검사(꼭 있어야 함 · 글자 수 · 정수 · 날짜 · 꼴)를 먼저 하고, 서버가 돌려준 칸 오류도 그 칸 아래에 보인다
 * - 바뀐 것이 있을 때 [취소]는 한 번 묻고(그 자리에서), 창을 닫으려 하면 브라우저가 묻는다
 * - 저장 충돌(내가 연 판 뒤에 다른 저장이 있었음): readLatest로 지금 판을 읽어 무엇이 바뀌었는지 보이고
 *   [다시 읽기](내 것을 버리고 지금 판으로) · [내 것 다시 적용](지금 판 위에 내가 바꾼 칸만 얹음)을 고르게 한다
 * 저장은 받은 함수로(만들기 · 고치기는 부르는 쪽이 정한다). 꼭 있어야 하는 칸은 표시하지 않고 선택 칸에만 「선택」.
 */
export function RecordEditor({
  screen,
  title,
  initialTitle = '',
  initialValues = {},
  initialDescription,
  baseVersion,
  readLatest,
  choices,
  submitLabel,
  onSave,
  onClose,
  designIds,
  afterName,
  bodyRequired,
  hideName,
  shows,
  nameLabel = '이름',
  nameFor,
  fieldInputs,
}: {
  screen: KindScreen;
  /** 패널 제목 */
  title: string;
  initialTitle?: string;
  initialValues?: FieldValues;
  initialDescription?: string;
  /** 고치기일 때 내가 연 버전 */
  baseVersion?: number;
  /** 저장 충돌 때 지금 판을 읽는다(고치기일 때) */
  readLatest?: () => Promise<object>;
  /** 다른 기록을 가리키는 칸(또는 고르는 줄 배열)마다 고를 거리 */
  choices?: Record<string, Choices>;
  submitLabel: string;
  onSave: (title: string, values: FieldValues, more: SaveMore) => Promise<void>;
  onClose: () => void;
  /** 화면 설계 항목 ID — 이름 칸 · 저장 · 취소 */
  designIds?: { name?: string; body?: string; save?: string; cancel?: string };
  /** 이름 칸 바로 아래에 넣는 칸 — 아래 칸의 구성을 바꾸는 고르기처럼 화면 정의 밖의 것. 함수면 지금 값을 받는다 */
  afterName?: ReactNode | ((values: FieldValues) => ReactNode);
  /** 설명을 꼭 적어야 하는 화면 — 「선택」을 붙이지 않는다(검사는 저장하는 쪽이 한다) */
  bodyRequired?: boolean;
  /** 이름을 화면이 정하는 곳(처음 이름 그대로 저장) — 이름 칸을 그리지 않는다 */
  hideName?: boolean;
  /** 지금 값에 따라 보이는 칸 — 숨은 칸은 검사하지도 않는다 */
  shows?: (key: string, values: FieldValues) => boolean;
  /** 이름 칸의 이름표 */
  nameLabel?: string;
  /** 값에 따라 이름 칸을 숨기거나, 비었을 때 대신 쓸 이름 */
  nameFor?: (values: FieldValues) => { hidden?: boolean; fallback?: string };
  /**
   * 칸 키 → 그 칸의 입력을 대신 그리는 함수 — 형마다의 기본 입력으로는 고를 수 없는 칸(두 단계 고름 등). 값 · 검사 · 저장은 틀이 그대로 맡는다.
   * 넘기지 않은 칸은 기본 입력
   */
  fieldInputs?: Record<string, (props: FieldInputProps) => ReactNode>;
}) {
  const withBody = screen.detailFields.includes(BODY_KEY);
  const [start, setStart] = useState<RecordSnapshot>({
    title: initialTitle,
    description: initialDescription,
    values: initialValues,
  });
  const [version, setVersion] = useState(baseVersion);
  const [draft, setDraft] = useState<RecordSnapshot>(start);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [conflict, setConflict] = useState<Conflict | null>(null);
  const [rebased, setRebased] = useState<number | null>(null);
  const [asking, setAsking] = useState(false);
  const requestKey = useRef<string | null>(null);
  const dirty = changedKeys(screen, start, draft).length > 0;
  const shownOf = (values: FieldValues) =>
    shows ? { ...screen, fields: screen.fields.filter((f) => shows(f.key, values)) } : screen;

  // 바뀐 것이 있는 채로 창을 닫거나 새로 고치면 브라우저가 한 번 묻는다
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const set = (key: string, value: unknown) => {
    requestKey.current = null;
    const next = ((old: RecordSnapshot): RecordSnapshot => {
      if (key === TITLE_KEY) return { ...old, title: typeof value === 'string' ? value : '' };
      if (key === BODY_KEY)
        return { ...old, description: typeof value === 'string' ? value : undefined };
      const values = { ...old.values };
      if (value === undefined) delete values[key];
      else values[key] = value;
      return { ...old, values };
    })(draft);
    setDraft(next);
    // 오류가 떠 있던 칸은 값이 바뀌면 다시 판정한다 — 맞게 고치면 그 자리에서 지운다
    if (errors[key]) {
      const again = checkDraft(shownOf(next.values), next)[key];
      // 걸린 칸을 다 고치면 아래의 「확인해 주세요」도 지운다
      if (!again && Object.keys(errors).length === 1) setFailure(null);
      setErrors((old) => {
        const rest = { ...old };
        if (again) rest[key] = again;
        else delete rest[key];
        return rest;
      });
    }
  };

  /** 저장할 모습 — 이름을 숨겼거나 비웠으면 화면이 준 이름을 쓴다 */
  const named = (from: RecordSnapshot): RecordSnapshot => {
    const rule = nameFor?.(from.values);
    return rule?.fallback && (rule.hidden || !from.title.trim())
      ? { ...from, title: rule.fallback }
      : from;
  };

  const save = async () => {
    const sent = named(draft);
    const found = checkDraft(shownOf(sent.values), sent);
    setErrors(found);
    if (Object.keys(found).length) return;
    setBusy(true);
    setFailure(null);
    requestKey.current ??= crypto.randomUUID();
    try {
      await onSave(sent.title.trim(), sent.values, {
        description: draft.description,
        baseVersion: version,
        before: start,
        requestKey: requestKey.current,
      });
    } catch (error) {
      const shape = error instanceof HttpError ? problemShape(error) : null;
      if (error instanceof HttpError && error.status !== 0) requestKey.current = null;
      if (shape === 'stale-version' && readLatest) {
        try {
          const latest = await readLatest();
          const theirs = snapshotOf(latest);
          setConflict({
            base: start,
            theirs,
            theirsVersion: (latest as { version?: number }).version ?? (version ?? 0) + 1,
          });
          setFailure(null);
        } catch {
          setFailure('그 사이 다른 저장이 있었는데 지금 판을 읽지 못했습니다 — 다시 시도해 주세요');
        }
        return;
      }
      if (error instanceof HttpError && error.errors.length) {
        const byField: Record<string, string> = {};
        for (const item of error.errors) {
          const key = fieldOfPath(item.field);
          if (key) byField[key] = item.message ?? '이 값은 받을 수 없습니다';
        }
        setErrors(byField);
      }
      setFailure(
        shape === 'action-blocked'
          ? '이 기록을 쓸 권한이 없습니다'
          : error instanceof HttpError && error.detail
            ? error.detail
            : t('req.edit.failed'),
      );
    } finally {
      setBusy(false);
    }
  };

  const close = () => {
    if (dirty && !asking) {
      setAsking(true);
      return;
    }
    onClose();
  };

  return (
    <aside
      aria-label={title}
      className="sticky top-0 max-h-[calc(100dvh-7rem)] w-full shrink-0 overflow-y-auto rounded-card border border-surface-border bg-surface-raised p-4"
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-xl font-bold text-text-strong">{title}</h2>
        <Button onClick={close} aria-label="편집 닫기">
          ×
        </Button>
      </div>
      {version !== undefined ? (
        <p className="mb-2 text-md text-text-muted">
          버전 {version}에서 고치는 중 — 저장하면 버전 {version + 1}이 됩니다
        </p>
      ) : null}
      {conflict ? (
        <RecordConflict
          rows={conflictRows(screen, conflict.base, conflict.theirs, draft)}
          baseVersion={version ?? 0}
          theirsVersion={conflict.theirsVersion}
          onReload={() => {
            setStart(conflict.theirs);
            setDraft(conflict.theirs);
            setVersion(conflict.theirsVersion);
            setConflict(null);
            setRebased(null);
            setErrors({});
          }}
          onReapply={() => {
            setDraft(reapply(screen, conflict.base, conflict.theirs, draft));
            setStart(conflict.theirs);
            setVersion(conflict.theirsVersion);
            setRebased(conflict.theirsVersion);
            setConflict(null);
            requestKey.current = null;
          }}
        />
      ) : null}
      {rebased !== null ? (
        <p role="status" className="mb-2 text-md text-text-default">
          버전 {rebased} 위에 내가 바꾼 칸을 다시 얹었습니다 — 저장을 눌러야 저장됩니다
        </p>
      ) : null}
      <form
        noValidate
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        {hideName || nameFor?.(draft.values).hidden ? null : (
          <TextField
            data-design-id={designIds?.name}
            label={nameLabel}
            value={draft.title}
            maxLength={500}
            error={errors[TITLE_KEY]}
            onChange={(event) => set(TITLE_KEY, event.target.value)}
          />
        )}
        {typeof afterName === 'function' ? afterName(draft.values) : afterName}
        {withBody ? (
          <TextareaField
            data-design-id={designIds?.body}
            label="설명"
            optional={!bodyRequired}
            value={draft.description ?? ''}
            error={errors[BODY_KEY]}
            onChange={(event) => set(BODY_KEY, event.target.value || undefined)}
          />
        ) : null}
        {shownOf(draft.values)
          .fields.filter((field) => !field.readOnly)
          .map((field) => {
            const custom = fieldInputs?.[field.key];
            const props: FieldInputProps = {
              field,
              value: draft.values[field.key],
              error: errors[field.key],
              onChange: (value) => set(field.key, value),
            };
            return custom ? (
              <div key={field.key}>{custom(props)}</div>
            ) : (
              <FieldInput key={field.key} {...props} choices={choices?.[field.key]} />
            );
          })}
        {screen.lineArrays.map((array) =>
          array.pick ? (
            <LinePicker
              key={array.name}
              array={array as LineArrayScreen & { pick: NonNullable<LineArrayScreen['pick']> }}
              error={errors[array.name]}
              lines={
                Array.isArray(draft.values[array.name])
                  ? (draft.values[array.name] as LineValues[])
                  : []
              }
              choices={choices?.[array.name] ?? []}
              onChange={(lines) => set(array.name, lines)}
            />
          ) : null,
        )}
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
            data-design-id={designIds?.save}
            type="submit"
            variant="primary"
            busy={busy}
            disabled={!!conflict}
          >
            {submitLabel}
          </Button>
          <Button data-design-id={designIds?.cancel} disabled={busy} onClick={close}>
            {t('common.cancel')}
          </Button>
          {dirty ? (
            <span role="status" className="self-center text-md text-text-muted">
              바뀐 것 있음
            </span>
          ) : null}
        </div>
      </form>
    </aside>
  );
}
