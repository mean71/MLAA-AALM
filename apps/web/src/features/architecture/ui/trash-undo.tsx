import { useState } from 'react';

import { HttpError } from '../../../shared/api/http-error';
import { cn } from '../../../shared/lib/cn';
import { restoreRecord, useTrashRefresh } from '../../foundation/records';

/** 방금 휴지통으로 옮긴 기록 — 옮기기는 버전을 더하지 않으므로 본 버전 그대로 되살린다 */
export type Trashed = { id: string; version: number };

/** 알림 — 휴지통으로 옮긴 직후면 [되돌리기]가 붙는다 */
export type TrashNotice = { ok: boolean; text: string; undo?: readonly Trashed[] };

/**
 * 쓰기 결과 알림. 휴지통으로 옮긴 직후에는 [되돌리기]로 그 자리에서 꺼낸다(확인을 묻지 않음 — 되돌릴 수 있는 일).
 * 다른 일을 시작하면 화면이 알림을 지우므로 되돌리기도 함께 사라진다. 그 뒤에는 휴지통 보기에서 복원한다.
 */
export function NoticeLine({
  projectId,
  notice,
  onChange,
}: {
  projectId: string;
  notice: TrashNotice | null;
  onChange: (next: TrashNotice | null) => void;
}) {
  const refresh = useTrashRefresh(projectId);
  const [busy, setBusy] = useState(false);
  if (!notice) return null;
  const undo = async (rows: readonly Trashed[]) => {
    setBusy(true);
    try {
      for (const row of rows) await restoreRecord(row.id, row.version);
      onChange({ ok: true, text: '되돌렸습니다 — 휴지통에서 꺼냈습니다' });
    } catch (error) {
      onChange({
        ok: false,
        text:
          '되돌리지 못했습니다' +
          (error instanceof HttpError && error.detail ? ' — ' + error.detail : '') +
          '. 휴지통 보기에서 복원할 수 있습니다',
      });
    } finally {
      await refresh();
      setBusy(false);
    }
  };
  return (
    <p
      role={notice.ok ? 'status' : 'alert'}
      className={cn(
        'mb-3 flex flex-wrap items-center gap-2',
        notice.ok ? 'text-tone-success-fg' : 'text-tone-danger-fg',
      )}
    >
      {notice.text}
      {notice.undo?.length ? (
        <button
          type="button"
          disabled={busy}
          onClick={() => void undo(notice.undo ?? [])}
          className="rounded-md border border-surface-border-strong bg-surface-raised px-2 py-0.5 text-md text-text-default hover:bg-state-hover disabled:opacity-50"
        >
          되돌리기
        </button>
      ) : null}
    </p>
  );
}

/** 휴지통으로 옮긴 결과를 알림으로 — 성공한 것만 되돌리기 대상 */
export function trashNotice(
  summary: { done?: string | null; failed?: string | null },
  results: ReadonlyArray<{ id: string; ok: boolean }>,
  targets: readonly Trashed[],
): TrashNotice {
  if (summary.failed) return { ok: false, text: summary.failed };
  const ok = new Set(results.filter((result) => result.ok).map((result) => result.id));
  return {
    ok: true,
    text: summary.done ?? '',
    undo: targets.filter((target) => ok.has(target.id)),
  };
}
