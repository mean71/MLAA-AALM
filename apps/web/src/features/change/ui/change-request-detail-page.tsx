import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useId, useRef, useState } from 'react';
import { Link } from 'react-router';
import {
  getChangeRequestsChangeRequestIdOptions,
  getRecordsRecordIdOptions,
} from '../../../shared/api/generated/@tanstack/react-query.gen';
import { HttpError } from '../../../shared/api/http-error';
import { problemShape } from '../../../shared/api/problem-display';
import { t } from '../../../shared/i18n/t';
import { Button } from '../../../shared/ui/base/button';
import { Skeleton } from '../../../shared/ui/base/skeleton';
import { PageHead } from '../../../shared/ui/page-head/page-head';
import { ErrorState, NotFoundState } from '../../../shared/ui/state/state-panel';
import {
  approveAndApply,
  asChangeRequest,
  fieldLabelKey,
  isOpen,
  rejectChange,
  valueText,
  type ChangeTarget,
} from '../model/change-requests';
import { formatWhen } from './change-requests-page';

/** 대상 기록 하나의 비교 — 칸마다 이전 값과 새 값을 나란히 */
function TargetCompare({ projectId, target }: { projectId: string; target: ChangeTarget }) {
  const record = useQuery(getRecordsRecordIdOptions({ path: { record_id: target.target_id } }));
  const head = record.data ? `${record.data.no} ${record.data.title ?? ''}`.trim() : '';
  return (
    <section className="rounded-card border border-surface-border bg-surface-raised p-4">
      <h2 className="mb-1 text-lg font-bold text-text-strong">
        {head ? (
          <Link
            to={`/projects/${projectId}/requirements/${target.target_id}`}
            className="text-text-link underline"
          >
            {head}
          </Link>
        ) : (
          t('chg.detail.target')
        )}
      </h2>
      <p className="mb-3 text-md text-text-muted">
        {t('chg.detail.versions', {
          seen: target.seen_ver,
          now: record.data ? record.data.version : '…',
        })}
      </p>
      <div className="overflow-x-auto">
        <table aria-label={t('chg.detail.compare')} className="w-full border-collapse text-lg">
          <thead>
            <tr>
              {(['chg.cmp.field', 'chg.cmp.old', 'chg.cmp.new'] as const).map((key) => (
                <th
                  key={key}
                  scope="col"
                  className="border-b border-table-border bg-table-header-bg px-3 py-2 text-left text-sm font-bold text-text-muted"
                >
                  {t(key)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {target.changes.map((change) => {
              const key = fieldLabelKey(change.path.field ?? change.path.array ?? '');
              const name = key ? t(key) : (change.path.field ?? change.path.array);
              return (
                <tr
                  key={`${change.path.array ?? ''}#${change.path.line_id ?? ''}#${change.path.field}`}
                >
                  <th
                    scope="row"
                    className="border-b border-table-border px-3 py-2 text-left font-semibold text-text-strong"
                  >
                    {change.path.array
                      ? t('chg.cmp.line', { line: change.path.line_id ?? '', field: name ?? '' })
                      : name}
                  </th>
                  <td className="border-b border-table-border px-3 py-2 text-text-muted">
                    {valueText(change.old) || t('chg.cmp.empty')}
                  </td>
                  <td className="border-b border-table-border px-3 py-2 text-text-strong">
                    {valueText(change.new_value) || t('chg.cmp.empty')}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** 변경 요청 상세 — 바뀌는 것을 견주어 보고 승인(반영)하거나 반려한다 */
export function ChangeRequestDetailPage({
  projectId,
  changeRequestId,
}: {
  projectId: string;
  changeRequestId: string;
}) {
  const queryClient = useQueryClient();
  const query = useQuery(
    getChangeRequestsChangeRequestIdOptions({ path: { change_request_id: changeRequestId } }),
  );
  const [busy, setBusy] = useState<'approve' | 'reject' | null>(null);
  const [reason, setReason] = useState('');
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const requestKey = useRef<string | null>(null);
  const reasonId = useId();

  if (query.isError && !query.data) {
    if (query.error instanceof HttpError) {
      const shape = problemShape(query.error);
      if (shape === 'not-found' || shape === 'action-blocked') {
        return <NotFoundState onHome={() => window.location.assign('/')} />;
      }
    }
    return (
      <ErrorState
        error={query.error}
        onRetry={() => void query.refetch()}
        retrying={query.isFetching}
      />
    );
  }
  if (!query.data) {
    return (
      <div role="status" aria-label={t('common.loading')} className="flex flex-col gap-3">
        <Skeleton className="h-6 w-64" />
        <Skeleton className="h-32 w-full" />
      </div>
    );
  }

  const request = asChangeRequest(query.data);
  const open = isOpen(request);
  const run = async (kind: 'approve' | 'reject') => {
    if (kind === 'reject' && reason.trim() === '') {
      setNote({ ok: false, text: t('chg.reject.reasonRequired') });
      return;
    }
    setBusy(kind);
    setNote(null);
    requestKey.current ??= crypto.randomUUID();
    try {
      if (kind === 'approve') {
        await approveAndApply(projectId, changeRequestId, requestKey.current);
      } else {
        await rejectChange(changeRequestId, reason, requestKey.current);
      }
      requestKey.current = null;
      setNote({ ok: true, text: t(kind === 'approve' ? 'chg.approve.done' : 'chg.reject.done') });
      void queryClient.invalidateQueries();
    } catch (error) {
      if (error instanceof HttpError && error.status !== 0) {
        requestKey.current = null;
      }
      const shape = error instanceof HttpError ? problemShape(error) : null;
      setNote({
        ok: false,
        text:
          shape === 'action-blocked'
            ? t('chg.act.forbidden')
            : shape === 'stale-version' || shape === 'state-conflict'
              ? t('chg.act.stale')
              : t(kind === 'approve' ? 'chg.approve.failed' : 'chg.reject.failed'),
      });
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <p className="mb-1">
        <Link to={`/projects/${projectId}/changes`} className="text-md text-text-link underline">
          {t('page.changes.title')}
        </Link>
      </p>
      <PageHead title={t('chg.detail.title', { when: formatWhen(request.change_request_at) })} />
      <p className="mb-4 flex flex-wrap gap-4 text-md text-text-muted">
        <span>{t('chg.detail.status', { status: request.status })}</span>
        {request.done_at ? (
          <span>{t('chg.detail.done', { when: formatWhen(request.done_at) })}</span>
        ) : null}
      </p>
      {note ? (
        <p
          role={note.ok ? 'status' : 'alert'}
          className={note.ok ? 'mb-3 text-tone-success-fg' : 'mb-3 text-tone-danger-fg'}
        >
          {note.text}
        </p>
      ) : null}
      <dl className="mb-4 grid grid-cols-[8rem_1fr] gap-y-2 rounded-card border border-surface-border bg-surface-raised p-4 text-lg">
        <dt className="text-text-muted">{t('chg.col.reason')}</dt>
        <dd className="text-text-strong">{request.reason || t('chg.cmp.empty')}</dd>
      </dl>
      <div className="flex flex-col gap-4">
        {request.targets.map((target) => (
          <TargetCompare key={target.target_id} projectId={projectId} target={target} />
        ))}
      </div>
      {open ? (
        <div className="mt-4 flex flex-col gap-3 rounded-card border border-surface-border bg-surface-raised p-4">
          <div className="flex flex-col gap-1">
            <label htmlFor={reasonId} className="text-md font-semibold text-text-strong">
              {t('chg.reject.reason')}
              <span className="ml-1 font-regular text-text-subtle">
                {t('chg.reject.reasonHint')}
              </span>
            </label>
            <textarea
              id={reasonId}
              rows={2}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              className="input rounded-md border border-surface-border-strong bg-surface-raised p-2 text-text-strong"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button
              variant="danger"
              busy={busy === 'reject'}
              busyLabel={t('req.edit.busy')}
              disabled={busy !== null}
              onClick={() => void run('reject')}
            >
              {t('chg.reject')}
            </Button>
            <Button
              variant="primary"
              busy={busy === 'approve'}
              busyLabel={t('req.approve.busy')}
              disabled={busy !== null}
              onClick={() => void run('approve')}
            >
              {t('chg.approve')}
            </Button>
          </div>
        </div>
      ) : null}
    </>
  );
}
