import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';

import { HttpError } from '../../../../shared/api/http-error';
import type { RecordView } from '../../../../shared/api/generated/types.gen';
import { personLabel, useProjectPeople } from '../../../../shared/api/use-project-people';
import { t } from '../../../../shared/i18n/t';
import { Button } from '../../../../shared/ui/base/button';
import { DataTable } from '../../../../shared/ui/data-grid/data-table';
import { ErrorState } from '../../../../shared/ui/state/state-panel';
import {
  deleteRecords,
  type RecordKind,
  restoreRecord,
  useReferrers,
  useTrash,
  useTrashRefresh,
  type TrashResult,
} from '../api/record-writes';

/** 지울 기록 — 번호 · 이름과 내가 본 버전 */
export type TrashTarget = { id: string; no: string; title: string; version: number };

const when = (value: string | undefined) =>
  value ? new Date(value).toLocaleString('ko-KR', { dateStyle: 'medium', timeStyle: 'short' }) : '';

/**
 * 휴지통으로 옮기기의 확인 — 창 없이 그 자리에서 한 번. 여러 개를 골라도 확인은 한 번이고,
 * 이 기록들을 가리키는 기록의 수와 목록을 함께 보인다(옮기면 그쪽에 「삭제된 기록 참조」로 보인다).
 * blockedBy를 주면 그 종류의 기록이 가리키는 동안은 옮기지 못한다 — 까닭과 가리키는 기록 · 그리로 가는 길을 보인다
 * (요구가 가리키는 기능 영역).
 */
export function TrashConfirm({
  projectId,
  targets,
  onCancel,
  onDone,
  blockedBy,
  blockedPath,
  designId,
}: {
  projectId: string;
  targets: readonly TrashTarget[];
  /** 이 종류의 기록이 가리키는 동안은 옮기지 못한다 */
  blockedBy?: RecordKind;
  /** 막는 기록으로 가는 길(없으면 요구 상세) */
  blockedPath?: (id: string) => string;
  /** 확인 묶음의 화면 설계 항목 ID */
  designId?: string;
  onCancel: () => void;
  onDone: (results: TrashResult[]) => void;
}) {
  const referrers = useReferrers(targets.map((target) => target.id));
  const refresh = useTrashRefresh(projectId);
  const [busy, setBusy] = useState(false);
  const chosen = new Set(targets.map((target) => target.id));
  // 고른 기록끼리 가리키는 것은 함께 옮겨지므로 세지 않는다
  const pointing = referrers
    .flatMap((query) => query.data?.items ?? [])
    .filter((row) => !chosen.has(row.from_id ?? ''));
  const unique = [...new Map(pointing.map((row) => [row.from_id, row])).values()];
  const loading = referrers.some((query) => query.isPending);
  const failed = referrers.find((query) => query.isError);
  const first = targets[0];
  const blocking = blockedBy ? unique.filter((row) => row.kind === blockedBy) : [];
  if (!loading && !failed && blocking.length) {
    return (
      <div
        role="group"
        aria-label={t('trash.blocked.title')}
        className="flex flex-col gap-2 rounded-lg border border-tone-danger-border bg-tone-danger-bg p-3"
      >
        <p role="alert" className="text-md font-semibold text-tone-danger-fg">
          {t('trash.blocked.area', { n: blocking.length })}
        </p>
        <ul className="list-disc pl-5 text-md">
          {blocking.slice(0, 20).map((row) => (
            <li key={row.from_id}>
              <Link
                to={
                  blockedPath?.(row.from_id ?? '') ??
                  `/projects/${encodeURIComponent(projectId)}/requirements/${encodeURIComponent(row.from_id ?? '')}`
                }
                className="rounded-sm text-text-link underline"
              >
                {`${row.no ?? ''} ${row.title ?? ''}`.trim()}
              </Link>
            </li>
          ))}
        </ul>
        <div className="flex justify-end">
          <Button onClick={onCancel}>{t('area.close')}</Button>
        </div>
      </div>
    );
  }
  return (
    <div
      role="group"
      data-design-id={designId}
      aria-label={t('trash.delete.do')}
      className="flex flex-col gap-2 rounded-lg border border-tone-warning-border bg-tone-warning-bg p-3"
    >
      <p className="text-md font-semibold text-text-strong">
        {targets.length === 1 && first
          ? t('trash.delete.one', { name: `${first.no} ${first.title}`.trim() })
          : t('trash.delete.many', { n: targets.length })}
      </p>
      {failed ? (
        <ErrorState error={failed.error} onRetry={() => void failed.refetch()} />
      ) : loading ? (
        <p role="status" className="text-md">
          {t('common.loading')}
        </p>
      ) : unique.length ? (
        <>
          <p className="text-md text-text-strong">
            {t('trash.delete.referrers', { n: unique.length })}
          </p>
          <ul className="list-disc pl-5 text-md">
            {unique.slice(0, 20).map((row) => (
              <li key={row.from_id}>{`${row.no ?? ''} ${row.title ?? ''}`.trim()}</li>
            ))}
          </ul>
        </>
      ) : (
        <p className="text-md text-text-muted">{t('trash.delete.referrers.none')}</p>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <Button disabled={busy} onClick={onCancel}>
          {t('common.cancel')}
        </Button>
        <Button
          variant="danger"
          busy={busy}
          disabled={busy || loading || !!failed}
          onClick={() => {
            setBusy(true);
            void deleteRecords(targets)
              .then(async (results) => {
                // 먼저 알린다 — 지운 기록의 상세를 닫은 뒤에 다시 읽어야 사라진 기록을 다시 부르지 않는다
                onDone(results);
                await refresh(results.filter((row) => row.ok).map((row) => row.id));
              })
              .finally(() => setBusy(false));
          }}
        >
          {t('trash.delete.do')}
        </Button>
      </div>
    </div>
  );
}

/** 옮긴 결과의 한 줄 — 옮긴 수와 옮기지 못한 수 · 까닭 */
export function trashSummary(results: readonly TrashResult[]): {
  done: string | null;
  failed: string | null;
} {
  const ok = results.filter((result) => result.ok).length;
  const bad = results.filter((result) => !result.ok);
  return {
    done:
      ok === 0
        ? null
        : results.length === 1
          ? t('trash.delete.done')
          : t('trash.delete.doneMany', { n: ok }),
    failed: bad.length
      ? t('trash.delete.failedSome', {
          n: bad.length,
          reason: bad[0]?.reason ?? t('trash.delete.failed'),
        })
      : null,
  };
}

/**
 * 휴지통의 기록(종류 하나) — 옮긴 때 최신 순, 옮긴 때 · 옮긴 사람을 보이고 줄마다 [복원].
 * 복원은 되돌릴 수 있는 일이라 확인을 묻지 않는다. 복원 권한이 없으면 단추를 두지 않는다.
 * 종류마다 더 보일 열은 extra로 받는다(번호 · 이름 · 옮긴 때 · 옮긴 사람은 늘 있다).
 */
export function TrashList({
  projectId,
  kind = '요구',
  canWrite,
  page,
  size,
  onPage,
  extra,
  onRestored,
  designId = 'PG-COM-12:t-list',
  label,
}: {
  projectId: string;
  kind?: Parameters<typeof useTrash>[1];
  canWrite: boolean;
  page: number;
  size: 25 | 50 | 100;
  onPage: (page: number) => void;
  extra?: ReadonlyArray<{ key: string; header: string; cell: (row: RecordView) => ReactNode }>;
  /** 복원한 뒤(그 기록으로 가는 길을 보이는 등) */
  onRestored?: (row: RecordView) => void;
  designId?: string;
  /** 표의 이름(없으면 요구 휴지통의 이름) */
  label?: string;
}) {
  const trash = useTrash(projectId, kind, page, size);
  const people = useProjectPeople(projectId);
  const refresh = useTrashRefresh(projectId);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  if (trash.isError && !trash.data) {
    return (
      <ErrorState
        error={trash.error}
        onRetry={() => void trash.refetch()}
        retrying={trash.isFetching}
      />
    );
  }
  const restore = async (row: RecordView) => {
    setBusy(row.id);
    setMessage(null);
    try {
      await restoreRecord(row.id, row.version);
      await refresh();
      setMessage({ ok: true, text: t('trash.restored') });
      onRestored?.(row);
    } catch (error) {
      setMessage({
        ok: false,
        text: error instanceof HttpError && error.detail ? error.detail : t('trash.restore.failed'),
      });
    } finally {
      setBusy(null);
    }
  };
  return (
    <div data-design-id={designId} className="flex flex-col gap-2">
      {message ? (
        <p
          role={message.ok ? 'status' : 'alert'}
          className={message.ok ? 'text-tone-success-fg' : 'text-tone-danger-fg'}
        >
          {message.text}
        </p>
      ) : null}
      <DataTable
        label={label ?? t('trash.table')}
        columns={[
          {
            key: 'no',
            header: t('req.col.no'),
            className: 'whitespace-nowrap font-mono',
            cell: (row) => row.no,
          },
          { key: 'title', header: t('req.col.name'), cell: (row) => row.title },
          ...(extra ?? []),
          {
            key: 'at',
            header: t('trash.col.at'),
            className: 'whitespace-nowrap',
            cell: (row) => when(row.trashed_at),
          },
          {
            key: 'by',
            header: t('trash.col.by'),
            className: 'whitespace-nowrap',
            cell: (row) => personLabel(people, row.trashed_by_id),
          },
          ...(canWrite
            ? [
                {
                  key: 'restore',
                  header: '',
                  cell: (row: RecordView) => (
                    <Button
                      aria-label={t('trash.restore.label', { no: row.no })}
                      busy={busy === row.id}
                      disabled={busy !== null}
                      onClick={() => void restore(row)}
                    >
                      {t('trash.restore')}
                    </Button>
                  ),
                },
              ]
            : []),
        ]}
        rows={trash.data?.items}
        rowKey={(row) => row.id}
        emptyText={t('trash.empty')}
        paging={
          trash.data ? { page, size, total: trash.data.total, showRange: true, onPage } : undefined
        }
      />
    </div>
  );
}
