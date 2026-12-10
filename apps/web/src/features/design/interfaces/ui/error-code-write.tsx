import { useEffect, useRef, useState } from 'react';

import { HttpError } from '../../../../shared/api/http-error';
import { problemShape } from '../../../../shared/api/problem-display';
import {
  canWriteKind,
  useProjectPermissions,
} from '../../../../shared/api/use-project-permissions';
import { useRecord } from '../../../../shared/api/use-record';
import { Button } from '../../../../shared/ui/base/button';
import { TextareaField, TextField } from '../../../../shared/ui/base/field';
import { Skeleton } from '../../../../shared/ui/base/skeleton';
import { ErrorState } from '../../../../shared/ui/state/state-panel';
import {
  changedKeys,
  conflictRows,
  createRecord,
  fieldOfPath,
  readLatestRecord,
  reapply,
  RecordConflict,
  saveRecord,
  snapshotOf,
  TITLE_KEY,
  useRecordWriteRefresh,
  type RecordSnapshot,
} from '../../../foundation/records';
import { checkErrorCode, CODE_KEY, codeOf, ERROR_CODE_SCREEN } from '../model/error-code-screen';

/** 오류 코드를 쓸 수 있는가 — 종류의 쓰기 행위가 내 유효 행위에 있을 때. 모르면 거짓 */
export function useCanWriteErrorCode(projectId: string): boolean {
  const permissions = useProjectPermissions(projectId);
  return canWriteKind(permissions.data, '오류 코드');
}

interface Conflict {
  base: RecordSnapshot;
  theirs: RecordSnapshot;
  theirsVersion: number;
}

const EMPTY: RecordSnapshot = { title: '', values: {} };

/**
 * 오류 코드 쓰기 옆 패널 — 코드 · HTTP 상태 · 보일 메시지 · 대응(선택).
 * 기록의 이름은 따로 묻지 않고 코드로 둔다. 같은 코드가 이미 있으면 저장하지 않고 코드 칸 아래에 알린다.
 * 그 사이 다른 저장이 있었으면 저장하지 않고 두 값을 나란히 보인 뒤 [다시 읽기] · [내 것 다시 적용]을 고르게 한다.
 */
export function ErrorCodeWritePanel({
  projectId,
  recordId,
  taken,
  onClose,
  onSaved,
}: {
  projectId: string;
  /** 없으면 새로 만들기 */
  recordId?: string;
  /** 이 프로젝트의 다른 오류 코드(고치는 기록 자신은 뺀 것) */
  taken: readonly string[];
  onClose: () => void;
  onSaved: (id: string) => void;
}) {
  const record = useRecord(
    { path: { record_id: recordId ?? '' } },
    { enabled: !!recordId, retry: false },
  );
  if (recordId && record.isError && !record.data)
    return (
      <ErrorState
        error={record.error}
        title="고칠 오류 코드를 불러오지 못했습니다"
        onRetry={() => void record.refetch()}
      />
    );
  if (recordId && !record.data)
    return (
      <div role="status" aria-label="불러오는 중" className="w-full p-4">
        <Skeleton className="h-40 w-full" />
      </div>
    );
  return (
    <ErrorCodeForm
      key={recordId ?? 'new'}
      projectId={projectId}
      recordId={recordId}
      initial={recordId ? snapshotOf(record.data) : EMPTY}
      initialVersion={recordId ? record.data?.version : undefined}
      taken={taken}
      onClose={onClose}
      onSaved={onSaved}
    />
  );
}

function ErrorCodeForm({
  projectId,
  recordId,
  initial,
  initialVersion,
  taken,
  onClose,
  onSaved,
}: {
  projectId: string;
  recordId?: string;
  initial: RecordSnapshot;
  initialVersion?: number;
  taken: readonly string[];
  onClose: () => void;
  onSaved: (id: string) => void;
}) {
  const screen = ERROR_CODE_SCREEN;
  const refresh = useRecordWriteRefresh(projectId);
  const [start, setStart] = useState(initial);
  const [draft, setDraft] = useState(initial);
  const [version, setVersion] = useState(initialVersion);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [conflict, setConflict] = useState<Conflict | null>(null);
  const [rebased, setRebased] = useState<number | null>(null);
  const [asking, setAsking] = useState(false);
  const requestKey = useRef<string | null>(null);
  const first = useRef<HTMLInputElement>(null);
  const title = recordId ? '오류 코드 고치기' : '오류 코드 더하기';
  // 이름은 저장할 때 코드로 맞추므로 바뀐 칸을 셀 때는 뺀다
  const dirty = changedKeys(screen, start, draft).some((key) => key !== TITLE_KEY);

  useEffect(() => first.current?.focus(), []);
  // 바뀐 것이 있는 채로 창을 닫거나 새로 고치면 브라우저가 한 번 묻는다
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const set = (key: string, text: string) => {
    requestKey.current = null;
    const values = { ...draft.values };
    if (text === '') delete values[key];
    else values[key] = text;
    const next = { ...draft, values };
    setDraft(next);
    // 오류가 떠 있던 칸은 값이 바뀌면 다시 판정한다
    if (errors[key]) {
      const again = checkErrorCode(next, taken)[key];
      setErrors((old) => {
        const rest = { ...old };
        if (again) rest[key] = again;
        else delete rest[key];
        return rest;
      });
    }
  };

  const save = async () => {
    const found = checkErrorCode(draft, taken);
    setErrors(found);
    if (Object.keys(found).length) return;
    setBusy(true);
    setFailure(null);
    requestKey.current ??= crypto.randomUUID();
    const out: RecordSnapshot = { ...draft, title: codeOf(draft) };
    try {
      if (recordId && version !== undefined) {
        await saveRecord(recordId, version, out, start, requestKey.current);
        await refresh();
        onSaved(recordId);
      } else {
        const made = await createRecord(projectId, '오류 코드', out, requestKey.current);
        await refresh();
        onSaved(made.id);
      }
    } catch (error) {
      const shape = error instanceof HttpError ? problemShape(error) : null;
      if (error instanceof HttpError && error.status !== 0) requestKey.current = null;
      if (shape === 'stale-version' && recordId) {
        try {
          const latest = await readLatestRecord(recordId);
          setConflict({
            base: start,
            theirs: snapshotOf(latest),
            theirsVersion: latest.version ?? (version ?? 0) + 1,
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
          // 이름은 코드에서 오므로 이름의 오류는 코드 칸에 보인다
          if (key)
            byField[key === TITLE_KEY ? CODE_KEY : key] =
              item.message ?? '이 값은 받을 수 없습니다';
        }
        setErrors(byField);
      }
      setFailure(
        shape === 'action-blocked'
          ? '오류 코드를 쓸 권한이 없습니다'
          : error instanceof HttpError && error.detail
            ? error.detail
            : '저장하지 못했습니다 — 적은 값은 그대로 있습니다. 다시 시도해 주세요',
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

  const text = (key: string) => {
    const value = draft.values[key];
    return typeof value === 'string' ? value : '';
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
          rows={conflictRows(screen, conflict.base, conflict.theirs, draft).filter(
            (row) => row.key !== TITLE_KEY,
          )}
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
        {screen.fields.map((field, index) =>
          field.multiline ? (
            <TextareaField
              key={field.key}
              label={field.label}
              optional={!field.required}
              rows={3}
              placeholder={field.hint}
              error={errors[field.key]}
              maxLength={field.max}
              value={text(field.key)}
              onChange={(event) => set(field.key, event.target.value)}
            />
          ) : (
            <TextField
              key={field.key}
              ref={index === 0 ? first : undefined}
              label={field.label}
              optional={!field.required}
              hint={field.hint}
              error={errors[field.key]}
              maxLength={field.max}
              value={text(field.key)}
              onChange={(event) => set(field.key, event.target.value)}
            />
          ),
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
          <Button type="submit" variant="primary" busy={busy} disabled={!!conflict}>
            저장
          </Button>
          <Button disabled={busy} onClick={close}>
            취소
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
