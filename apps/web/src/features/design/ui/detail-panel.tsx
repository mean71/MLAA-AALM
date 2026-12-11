import { useEffect, useRef, useState, type ReactNode } from 'react';

import { HttpError } from '../../../shared/api/http-error';
import { problemShape } from '../../../shared/api/problem-display';
import type { RecordView } from '../../../shared/api/generated/types.gen';
import { t } from '../../../shared/i18n/t';
import { Button } from '../../../shared/ui/base/button';
import { TextareaField } from '../../../shared/ui/base/field';
import {
  conflictRows,
  fieldOfPath,
  readLatestRecord,
  reapply,
  RecordConflict,
  snapshotOf,
  TrashConfirm,
  trashSummary,
  useRecordWriteRefresh,
  type KindScreen,
  type RecordKind,
  type RecordSnapshot,
} from '../../foundation/records';
import { needsRequest, writeDetail, type WriteOutcome } from '../api/detailed-writes';

/**
 * 상세 설계 편집 옆 패널의 틀 — 저장 · 취소(바뀐 것이 있으면 한 번 묻기) · 저장 충돌(두 판을 나란히) · 휴지통으로 옮기기(단추 ID가 있을 때만).
 * 승인된 적이 있는 기록이면 저장 대신 변경 요청으로 올린다. 칸은 부르는 쪽이 그린다.
 */
export function DetailPanel({
  projectId,
  kind,
  heading,
  base,
  screen,
  mine,
  dirty,
  check,
  onRebase,
  onServerErrors,
  onSaved,
  onTrashed,
  onClose,
  designIds,
  children,
}: {
  projectId: string;
  kind: RecordKind;
  heading: string;
  /** 고치는 기록 — 새로 만들면 없다 */
  base: RecordView | undefined;
  /** 저장 충돌에서 견줄 칸 */
  screen: KindScreen;
  /** 지금 적은 것 */
  mine: () => RecordSnapshot;
  dirty: boolean;
  /** 보내기 전 검사 — 걸리면 거짓 */
  check: () => boolean;
  /** 저장 충돌 뒤 새 바탕 위에 값을 놓는다 */
  onRebase: (record: RecordView, next: RecordSnapshot) => void;
  onServerErrors?: (errors: Record<string, string>) => void;
  onSaved: (outcome: WriteOutcome) => void;
  /** 휴지통으로 옮긴 뒤 — 휴지통 단추가 없는 패널은 두지 않는다 */
  onTrashed?: () => void;
  onClose: () => void;
  /** trash가 없으면 휴지통 단추를 그리지 않는다(따로 지우지 않는 기록의 일부를 고칠 때) */
  designIds: { title: string; save: string; cancel: string; proposal: string; trash?: string };
  children: ReactNode;
}) {
  const refresh = useRecordWriteRefresh(projectId);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [theirs, setTheirs] = useState<RecordView | null>(null);
  const [asking, setAsking] = useState<'close' | 'trash' | null>(null);
  const requestKey = useRef<string | null>(null);
  const head = useRef<HTMLHeadingElement>(null);
  const sent = useRef('');
  const proposing = needsRequest(base);

  useEffect(() => head.current?.focus(), []);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const save = async () => {
    setFailure(null);
    if (!check()) return;
    if (proposing && !dirty) {
      setFailure('바뀐 것이 없습니다');
      return;
    }
    setBusy(true);
    const next = mine();
    // 같은 내용을 다시 보낼 때만 같은 요청 번호를 쓴다
    const body = JSON.stringify([next, reason]);
    if (body !== sent.current) requestKey.current = null;
    sent.current = body;
    requestKey.current ??= crypto.randomUUID();
    try {
      const outcome = await writeDetail(projectId, kind, base, next, {
        requestKey: requestKey.current,
        reason,
      });
      await refresh();
      onSaved(outcome);
    } catch (error) {
      const shape = error instanceof HttpError ? problemShape(error) : null;
      if (error instanceof HttpError && error.status !== 0) requestKey.current = null;
      if (shape === 'stale-version' && base) {
        try {
          setTheirs((await readLatestRecord(base.id)) as RecordView);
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
        onServerErrors?.(byField);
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
    if (dirty && asking !== 'close') setAsking('close');
    else onClose();
  };

  return (
    <aside
      aria-label={heading}
      className="rounded-card border border-surface-border bg-surface-raised p-4"
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2
          ref={head}
          tabIndex={-1}
          data-design-id={designIds.title}
          className="text-xl font-bold text-text-strong outline-none"
        >
          {heading}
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
      {theirs && base ? (
        <RecordConflict
          rows={conflictRows(screen, snapshotOf(base), snapshotOf(theirs), mine())}
          baseVersion={base.version}
          theirsVersion={theirs.version}
          onReload={() => {
            onRebase(theirs, snapshotOf(theirs));
            setTheirs(null);
          }}
          onReapply={() => {
            onRebase(theirs, reapply(screen, snapshotOf(base), snapshotOf(theirs), mine()));
            setTheirs(null);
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
        {children}
        {proposing ? (
          <TextareaField
            label="바꾸는 이유"
            optional
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
        ) : null}
        {failure ? (
          <p role="alert" className="text-tone-danger-fg">
            {failure}
          </p>
        ) : null}
        {asking === 'close' ? (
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
              <Button onClick={() => setAsking(null)}>계속 쓰기</Button>
            </div>
          </div>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Button
            type="submit"
            variant="primary"
            busy={busy}
            disabled={!!theirs}
            data-design-id={proposing ? designIds.proposal : designIds.save}
          >
            {proposing ? '변경 요청으로 올리기' : base ? '저장' : '만들기'}
          </Button>
          <Button data-design-id={designIds.cancel} disabled={busy} onClick={close}>
            {t('common.cancel')}
          </Button>
          {base && !proposing && designIds.trash ? (
            <Button
              className="ml-auto"
              data-design-id={designIds.trash}
              disabled={busy}
              onClick={() => setAsking('trash')}
            >
              휴지통으로
            </Button>
          ) : null}
        </div>
      </form>
      {asking === 'trash' && base ? (
        <div className="mt-3">
          <TrashConfirm
            projectId={projectId}
            targets={[{ id: base.id, no: base.no, title: base.title ?? '', version: base.version }]}
            onCancel={() => setAsking(null)}
            onDone={(results) => {
              setAsking(null);
              const out = trashSummary(results);
              if (out.failed) setFailure(out.failed);
              else onTrashed?.();
            }}
          />
        </div>
      ) : null}
    </aside>
  );
}
