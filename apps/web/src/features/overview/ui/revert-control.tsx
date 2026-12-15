import { useRef, useState } from 'react';
import { HttpError } from '../../../shared/api/http-error';
import { problemShape } from '../../../shared/api/problem-display';
import { t } from '../../../shared/i18n/t';
import { Button } from '../../../shared/ui/base/button';
import { Dialog } from '../../../shared/ui/base/dialog';
import { revertRecord, useRecordWriteRefresh } from '../../foundation/records';

/** 지금 기록의 상태에서 되돌리기를 어떻게 보일지 — 단추 · 승인본 안내 · 없음 */
export function revertMode(
  record: { state?: string; trashed_at?: string } | undefined,
  canWrite: boolean,
  latest: number,
  target: number,
): 'button' | 'approved' | 'none' {
  if (!record || !canWrite || target === latest) return 'none';
  if (record.trashed_at || record.state === '폐기') return 'none';
  if (record.state === '승인') return 'approved';
  return record.state === '초안' || record.state === '승인 뒤 고침' ? 'button' : 'none';
}

/** 비교에서 고른 두 버전 가운데 되돌릴 지난 버전 — 지금 버전이 아닌 쪽(둘 다 지난 버전이면 앞 버전) */
export function revertTarget(from: number, to: number, latest: number): number {
  return from !== latest ? from : to;
}

/**
 * 이 버전으로 되돌리기 — 확인을 한 번 받고 지난 버전의 내용으로 새 버전을 만든다.
 * 그 사이 바뀌었으면 덮어쓰지 않고 알리며, 서버가 거부하면 받은 까닭을 그대로 보인다.
 */
export function RevertControl({
  recordId,
  projectId,
  record,
  canWrite,
  latest,
  target,
}: {
  recordId: string;
  projectId: string;
  record: { state?: string; trashed_at?: string } | undefined;
  canWrite: boolean;
  /** 지금 버전 */
  latest: number;
  /** 되돌릴 지난 버전 */
  target: number;
}) {
  const refresh = useRecordWriteRefresh(projectId);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const requestKey = useRef<string | null>(null);
  const mode = revertMode(record, canWrite, latest, target);

  const run = async () => {
    setBusy(true);
    setFailure(null);
    requestKey.current ??= crypto.randomUUID();
    try {
      const made = await revertRecord(recordId, latest, target, requestKey.current);
      requestKey.current = null;
      setAsking(false);
      setDone(t('history.revert.done', { n: target, m: made ?? latest + 1 }));
      await refresh();
    } catch (error) {
      if (error instanceof HttpError && error.status !== 0) requestKey.current = null;
      setAsking(false);
      if (error instanceof HttpError && problemShape(error) === 'stale-version') {
        setFailure(t('history.revert.stale'));
        await refresh();
      } else
        setFailure(
          error instanceof HttpError && error.detail ? error.detail : t('history.revert.failed'),
        );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      {mode === 'button' ? (
        <Button
          onClick={() => {
            setDone(null);
            setFailure(null);
            setAsking(true);
          }}
        >
          {t('history.revert')}
        </Button>
      ) : mode === 'approved' ? (
        <p className="text-md text-text-muted">{t('history.revert.approved')}</p>
      ) : null}
      {done ? (
        <p role="status" className="text-md text-text-default">
          {done}
        </p>
      ) : null}
      {failure ? (
        <p role="alert" className="text-md text-tone-danger-fg">
          {failure}
        </p>
      ) : null}
      <Dialog
        open={asking}
        title={t('history.revert')}
        onClose={() => setAsking(false)}
        actions={
          <>
            <Button disabled={busy} onClick={() => setAsking(false)}>
              {t('common.cancel')}
            </Button>
            <Button variant="primary" disabled={busy} onClick={() => void run()}>
              {t('history.revert.go')}
            </Button>
          </>
        }
      >
        <p>{t('history.revert.ask', { n: target })}</p>
      </Dialog>
    </div>
  );
}
