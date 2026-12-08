import { useRef, useState } from 'react';

import { HttpError } from '../../../shared/api/http-error';
import { problemShape } from '../../../shared/api/problem-display';
import { useRecord } from '../../../shared/api/use-record';
import { Button } from '../../../shared/ui/base/button';
import { SelectField, TextareaField, TextField } from '../../../shared/ui/base/field';
import {
  createDesignRecord,
  useTableDetail,
  removeDesignRecord,
  restoreDesignRecord,
  saveDesignRecord,
} from '../api/data-design';
import type { DesignRecord } from '../model/data-design';
import { draftOf, FORMS, toWrite, validate, type DesignKind, type Draft } from '../model/forms';

export interface TableChoice {
  id: string;
  label: string;
}

export interface DesignEditorProps {
  projectId: string;
  kind: DesignKind;
  /** 패널 제목(예: 「테이블 만들기」 · 「TBL-0012 편집」) */
  heading: string;
  initial: Draft;
  /** 고칠 기록 — 없으면 새로 만든다 */
  editing?: { id: string; version: number };
  /** 양식에 없는 고정 칸(예: 컬럼의 테이블) */
  fixed?: Record<string, unknown>;
  /** 테이블을 고르는 칸의 선택지 */
  tables: readonly TableChoice[];
  saveDesignId?: string;
  cancelDesignId?: string;
  onSaved: (id: string) => void;
  onCancel: () => void;
}

/** 쓰기 실패를 사람이 읽을 글로 — 먼저 고친 사람이 있으면 그 까닭 */
export function writeFailure(error: unknown, what: string): string {
  if (error instanceof HttpError && problemShape(error) === 'stale-version')
    return '다른 사람이 먼저 고쳤습니다 — 새로 불러온 뒤 다시 해 주세요. 적은 값은 그대로 있습니다';
  if (error instanceof HttpError && error.detail) return error.detail;
  return `${what}하지 못했습니다`;
}

/**
 * 데이터 설계 기록의 편집 패널 — 화면 옆에 붙는 패널(대화 상자가 아니다). 새로 만들면 초안 버전 1, 고치면 새 버전.
 * 비울 수 있는 칸에만 「선택」을 붙인다. 저장이 실패하면 적은 값을 그대로 둔다.
 */
export function DesignEditor({
  projectId,
  kind,
  heading,
  initial,
  editing,
  fixed,
  tables,
  saveDesignId,
  cancelDesignId,
  onSaved,
  onCancel,
}: DesignEditorProps) {
  const [draft, setDraft] = useState<Draft>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [discarding, setDiscarding] = useState(false);
  const requestKey = useRef<string | null>(null);
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  const set = (key: string, value: string) => setDraft((old) => ({ ...old, [key]: value }));

  const submit = async () => {
    setFailure(null);
    const found = validate(kind, draft);
    setErrors(found);
    if (Object.keys(found).length) return;
    if (editing && !dirty) {
      setFailure('바뀐 것이 없습니다');
      return;
    }
    setBusy(true);
    requestKey.current ??= crypto.randomUUID();
    try {
      const write = toWrite(kind, draft, fixed);
      if (editing) {
        await saveDesignRecord(kind, editing.id, editing.version, write, requestKey.current);
        onSaved(editing.id);
      } else {
        onSaved(await createDesignRecord(projectId, kind, write, requestKey.current));
      }
      requestKey.current = null;
    } catch (error) {
      if (error instanceof HttpError && error.status !== 0) requestKey.current = null;
      setFailure(writeFailure(error, '저장'));
    } finally {
      setBusy(false);
    }
  };

  const cancel = () => {
    if (dirty && !discarding) {
      setDiscarding(true);
      return;
    }
    onCancel();
  };

  return (
    <aside
      aria-label={heading}
      className="flex flex-col gap-3 rounded-card border border-surface-border bg-surface-raised p-4"
    >
      <h3 className="text-xl font-semibold text-text-strong">{heading}</h3>
      <form
        noValidate
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        {FORMS[kind].map((field) => {
          const common = {
            label: field.label,
            optional: field.optional,
            error: errors[field.key],
            value: draft[field.key] ?? '',
            disabled: busy,
          };
          const input =
            field.input.type === 'yesno' ? (
              <SelectField {...common} onChange={(event) => set(field.key, event.target.value)}>
                <option value="아니오">아니오</option>
                <option value="예">예</option>
              </SelectField>
            ) : field.input.type === 'choice' ? (
              <SelectField {...common} onChange={(event) => set(field.key, event.target.value)}>
                {field.optional ? <option value="">미정</option> : null}
                {field.input.options.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </SelectField>
            ) : field.input.type === 'table' ? (
              <SelectField {...common} onChange={(event) => set(field.key, event.target.value)}>
                <option value="">{field.optional ? '없음' : '테이블을 고르세요'}</option>
                {tables.map((table) => (
                  <option key={table.id} value={table.id}>
                    {table.label}
                  </option>
                ))}
              </SelectField>
            ) : field.input.type === 'column' ? (
              <ColumnPicker
                label={field.label}
                hint={field.hint}
                value={draft[field.key] ?? ''}
                tables={tables}
                disabled={busy}
                error={errors[field.key]}
                onChange={(value) => set(field.key, value)}
              />
            ) : field.input.type === 'text' && field.input.multiline ? (
              <TextareaField
                {...common}
                rows={3}
                onChange={(event) => set(field.key, event.target.value)}
              />
            ) : (
              <TextField
                {...common}
                hint={field.hint}
                inputMode={field.input.type === 'number' ? 'numeric' : undefined}
                onChange={(event) => set(field.key, event.target.value)}
              />
            );
          return (
            <div key={field.key} data-design-id={field.designId}>
              {input}
            </div>
          );
        })}
        {failure ? (
          <p role="alert" className="text-md text-tone-danger-fg">
            {failure}
          </p>
        ) : null}
        {discarding ? (
          <div
            role="group"
            aria-label="적은 것 버리기 확인"
            className="flex flex-wrap items-center gap-2"
          >
            <span className="text-md">적은 것을 버릴까요?</span>
            <Button variant="danger" onClick={onCancel}>
              버리기
            </Button>
            <Button onClick={() => setDiscarding(false)}>계속 쓰기</Button>
          </div>
        ) : null}
        <div className="flex gap-2">
          <Button type="submit" variant="primary" disabled={busy} data-design-id={saveDesignId}>
            {busy ? '저장하는 중…' : '저장'}
          </Button>
          <Button onClick={cancel} disabled={busy} data-design-id={cancelDesignId}>
            취소
          </Button>
        </div>
      </form>
    </aside>
  );
}

/**
 * 컬럼 고름 — 테이블을 고르면 그 테이블의 컬럼이 나온다. 고친 컬럼을 열면 그 컬럼의 테이블을 읽어 먼저 고른다.
 */
function ColumnPicker({
  label,
  hint,
  value,
  tables,
  disabled,
  error,
  onChange,
}: {
  label: string;
  hint?: string;
  value: string;
  tables: readonly TableChoice[];
  disabled: boolean;
  error?: string;
  onChange: (value: string) => void;
}) {
  const current = useRecord(
    { path: { record_id: value } },
    { enabled: Boolean(value), retry: false },
  );
  const [picked, setPicked] = useState<string | null>(null);
  const ownerTable = (current.data as DesignRecord<{ 'col.table'?: string }> | undefined)
    ?.field_values?.['col.table'];
  const tableId = picked ?? ownerTable ?? '';
  const detail = useTableDetail(tableId, Boolean(tableId));
  return (
    <div className="flex flex-col gap-2">
      <div data-design-id="PG-DSN-22-T1:f-fkt">
        <SelectField
          label={`${label} — 테이블`}
          optional
          value={tableId}
          disabled={disabled}
          onChange={(event) => {
            setPicked(event.target.value);
            onChange('');
          }}
        >
          <option value="">없음</option>
          {tables.map((table) => (
            <option key={table.id} value={table.id}>
              {table.label}
            </option>
          ))}
        </SelectField>
        {hint ? <p className="mt-1 text-md text-text-muted">{hint}</p> : null}
      </div>
      {tableId ? (
        <div data-design-id="PG-DSN-22-T1:f-fkc">
          <SelectField
            label={`${label} — 컬럼`}
            value={value}
            error={error}
            disabled={disabled || !detail.data}
            onChange={(event) => onChange(event.target.value)}
          >
            <option value="">{detail.data ? '컬럼을 고르세요' : '컬럼을 읽는 중…'}</option>
            {(detail.data?.columns ?? []).map((column) => (
              <option key={column.id} value={column.id}>
                {column.field_values?.['col.lname'] ?? column.title ?? column.no}
              </option>
            ))}
          </SelectField>
        </div>
      ) : null}
    </div>
  );
}

/**
 * 고칠 기록을 통째로 읽은 뒤 편집 패널을 연다 — 목록 · 그림의 응답은 칸 일부만 실어, 그것으로 양식을 채우면 빈 칸으로 보인다.
 */
export function RecordEditor({
  recordId,
  ...props
}: Omit<DesignEditorProps, 'initial' | 'editing'> & { recordId: string }) {
  const record = useRecord({ path: { record_id: recordId } }, { retry: false, staleTime: 0 });
  if (record.isError)
    return (
      <p role="alert" className="text-md text-tone-danger-fg">
        {writeFailure(record.error, '고칠 기록을 읽지')}
      </p>
    );
  if (!record.data) return <p className="text-md text-text-muted">고칠 기록을 읽는 중…</p>;
  const data = record.data as DesignRecord<object>;
  return (
    <DesignEditor
      {...props}
      initial={draftOf(props.kind, data)}
      editing={{ id: data.id, version: data.version }}
    />
  );
}

/** 보관 확인 — 그 자리의 한 줄(대화 상자 아님). 휴지통으로 옮기고 휴지통에서 되살릴 수 있다 */
export function RemoveConfirm({
  what,
  record,
  onDone,
  onCancel,
}: {
  what: string;
  record: { id: string; version: number };
  onDone: () => void;
  onCancel: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  return (
    <div
      role="group"
      aria-label="보관 확인"
      className="flex flex-wrap items-center gap-2 rounded-md border border-tone-warning-border bg-tone-warning-bg p-2 text-md"
    >
      <span>{what}을(를) 휴지통으로 옮깁니다 — 휴지통에서 되살릴 수 있습니다</span>
      <Button
        variant="danger"
        disabled={busy}
        onClick={() => {
          setBusy(true);
          removeDesignRecord(record.id, record.version)
            .then(onDone)
            .catch((error: unknown) => setFailure(writeFailure(error, '보관')))
            .finally(() => setBusy(false));
        }}
      >
        보관
      </Button>
      <Button onClick={onCancel} disabled={busy}>
        그만두기
      </Button>
      {failure ? (
        <span role="alert" className="text-tone-danger-fg">
          {failure}
        </span>
      ) : null}
    </div>
  );
}

/** 되살리기 단추 — 휴지통의 줄 하나 */
export function RestoreButton({
  record,
  label,
  onDone,
  designId,
}: {
  record: { id: string; version: number };
  label: string;
  onDone: () => void;
  designId?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  return (
    <span className="inline-flex items-center gap-2">
      <Button
        aria-label={`${label} 되살리기`}
        data-design-id={designId}
        disabled={busy}
        onClick={() => {
          setBusy(true);
          restoreDesignRecord(record.id, record.version)
            .then(onDone)
            .catch((error: unknown) => setFailure(writeFailure(error, '되살리기')))
            .finally(() => setBusy(false));
        }}
      >
        되살리기
      </Button>
      {failure ? (
        <span role="alert" className="text-md text-tone-danger-fg">
          {failure}
        </span>
      ) : null}
    </span>
  );
}
