import { useChangeRefresh } from '../api/refresh';
import { useTargetRecords } from '../api/target-records';
import { useQ } from '../../../shared/api/queries.generated';

import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';

import { HttpError } from '../../../shared/api/http-error';
import { problemShape } from '../../../shared/api/problem-display';
import { useProjectPermissions } from '../../../shared/api/use-project-permissions';
import { personLabel, useProjectPeople } from '../../../shared/api/use-project-people';
import { t } from '../../../shared/i18n/t';
import { Button } from '../../../shared/ui/base/button';
import { TextareaField } from '../../../shared/ui/base/field';
import { Skeleton } from '../../../shared/ui/base/skeleton';
import { StatusBadge } from '../../../shared/ui/base/status-badge';
import { Tabs } from '../../../shared/ui/base/tabs';
import { DataTable } from '../../../shared/ui/data-grid/data-table';
import {
  DiffView,
  diffCounts,
  type DiffMode,
  type DiffRow,
} from '../../../shared/ui/diff/diff-view';
import { PageHead } from '../../../shared/ui/page-head/page-head';
import { ErrorState, NotFoundState } from '../../../shared/ui/state/state-panel';
import { useSession } from '../../foundation/auth';
import {
  asChangeRequest,
  changeFieldName,
  isOpen,
  statusTone,
  valueText,
  type ChangeTarget,
} from '../model/change-requests';
import { approveAndApply, rejectChange } from '../api/change-requests';
import { formatWhen } from './change-requests-page';
import { RequestRechecks } from './request-rechecks';

/** 대상 기록 하나의 비교 자리 */
function diffRows(target: ChangeTarget): DiffRow[] {
  return target.changes.map((change) => ({
    id: `${change.path.array ?? ''}#${change.path.line_id ?? ''}#${change.path.field ?? ''}`,
    label: changeFieldName(change, t),
    before: valueText(change.old),
    after: valueText(change.new_value),
  }));
}

function failureText(error: unknown, kind: 'approve' | 'reject'): string {
  const shape = error instanceof HttpError ? problemShape(error) : null;
  if (shape === 'action-blocked') return t('chg.act.forbidden');
  if (shape === 'stale-version' || shape === 'state-conflict') return t('chg.act.stale');
  if (shape === 'form-error' && error instanceof HttpError && error.detail) return error.detail;
  return t(kind === 'approve' ? 'chg.approve.failed' : 'chg.reject.failed');
}

/**
 * 변경 요청 상세 — 요청 · 대상 기록 · 비교 · 단추. 대상을 다 본 뒤 승인 카드에서 패스키로 승인(반영)하거나 반려한다.
 * 영향 추적 · 승인 판단에 걸리는 것 · 재확인 대상은 서버 조회가 없어 두지 않는다.
 */
export function ChangeRequestDetailPage({
  projectId,
  changeRequestId,
}: {
  projectId: string;
  changeRequestId: string;
}) {
  const navigate = useNavigate();
  const refresh = useChangeRefresh(projectId);
  const query = useQ('Q-0023-03', { path: { change_request_id: changeRequestId } });
  const permissions = useProjectPermissions(projectId);
  const people = useProjectPeople(projectId);
  const session = useSession();
  const targetIds = query.data?.targets?.flatMap((target) => target.target_id ?? []) ?? [];
  const records = useTargetRecords(targetIds);
  const [picked, setPicked] = useState<string | null>(null);
  const [seen, setSeen] = useState<ReadonlySet<string>>(new Set());
  const [mode, setMode] = useState<DiffMode>('side');
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState<'approve' | 'reject' | null>(null);
  const [reason, setReason] = useState('');
  const [failure, setFailure] = useState<string | null>(null);
  const requestKey = useRef<string | null>(null);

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
        title={t('chg.detail.failed')}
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
  const meId = session.me?.id;
  const actions = permissions.data?.actions ?? [];
  const canApprove = !permissions.isError && actions.includes('P-BASELINE-CHANGE');
  const canReject = !permissions.isError && actions.includes('P-BASELINE-REJECT');
  const current =
    request.targets.find((target) => target.target_id === picked) ?? request.targets[0];
  const viewed = new Set(seen);
  if (current) viewed.add(current.target_id);
  const unseen = request.targets.filter((target) => !viewed.has(target.target_id)).length;
  const recordOf = (id: string) => records[targetIds.indexOf(id)]?.data;
  const states = request.targets.map((target) => recordOf(target.target_id));
  const known = states.every((record) => record !== undefined);
  const hasApproved = states.some((record) => record?.approved_version !== undefined);
  const hasDraft = states.some((record) => record && record.approved_version === undefined);
  const mixed = known && hasApproved && hasDraft;
  const drifted = request.targets.filter((target) => {
    const record = recordOf(target.target_id);
    return record !== undefined && record.version !== target.seen_ver;
  }).length;
  const selfApproval = !!meId && request.acc_id === meId;
  const blockReason = unseen
    ? t('chg.approve.unseen', { n: unseen })
    : mixed
      ? t('chg.approve.mixed')
      : drifted
        ? t('chg.approve.drifted', { n: drifted })
        : null;
  const rows = current ? diffRows(current) : [];
  const counts = diffCounts(rows);

  const pick = (id: string) => {
    if (current) setSeen(new Set([...viewed, id]));
    setPicked(id);
  };
  const run = async (kind: 'approve' | 'reject') => {
    setBusy(kind);
    setFailure(null);
    requestKey.current ??= crypto.randomUUID();
    try {
      if (kind === 'approve') {
        await approveAndApply(projectId, changeRequestId, requestKey.current);
      } else {
        await rejectChange(changeRequestId, reason, requestKey.current);
      }
      requestKey.current = null;
      void refresh();
      void navigate(`/projects/${projectId}/changes`, {
        state: { notice: t(kind === 'approve' ? 'chg.approve.done' : 'chg.reject.done') },
      });
    } catch (error) {
      if (error instanceof HttpError && error.status !== 0) {
        requestKey.current = null;
      }
      setFailure(failureText(error, kind));
      setConfirming(false);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div data-screen-id="PG-CHG-02">
      <p className="mb-1">
        <Link to={`/projects/${projectId}/changes`} className="text-md text-text-link underline">
          {t('page.changes.title')}
        </Link>
      </p>
      <PageHead
        title={t('chg.detail.title', { when: formatWhen(request.change_request_at) })}
        actions={<StatusBadge tone={statusTone(request.status)}>{request.status}</StatusBadge>}
      />
      <dl className="mb-4 grid gap-x-4 gap-y-2 rounded-card border border-surface-border bg-surface-raised p-4 text-lg tablet:grid-cols-[max-content_1fr]">
        <dt className="text-text-muted">{t('chg.detail.who')}</dt>
        <dd className="text-text-strong">
          {personLabel(people, request.acc_id, meId)} · {formatWhen(request.change_request_at)}
        </dd>
        <dt className="text-text-muted">{t('chg.col.reason')}</dt>
        <dd className="text-text-strong">{request.reason || t('chg.cmp.empty')}</dd>
        {request.done_at ? (
          <>
            <dt className="text-text-muted">{t('chg.col.done')}</dt>
            <dd className="text-text-strong">{formatWhen(request.done_at)}</dd>
          </>
        ) : null}
      </dl>
      {failure ? (
        <p role="alert" className="mb-3 text-tone-danger-fg">
          {failure}
        </p>
      ) : null}
      <section className="mb-4">
        <h2 className="mb-2 text-xl font-bold text-text-strong">{t('chg.detail.targets')}</h2>
        <DataTable
          label={t('chg.detail.targets')}
          rows={request.targets}
          rowKey={(target) => target.target_id}
          selectedKey={current?.target_id}
          onRowClick={(target) => pick(target.target_id)}
          emptyText={t('chg.detail.noTargets')}
          columns={[
            {
              key: 'kind',
              header: t('chg.tgt.kind'),
              cell: (target) => recordOf(target.target_id)?.kind ?? '…',
            },
            {
              key: 'no',
              header: t('chg.tgt.no'),
              cell: (target) => {
                const record = recordOf(target.target_id);
                return record ? (
                  <Link
                    to={`/projects/${projectId}/requirements/${target.target_id}`}
                    className="font-mono text-text-link underline"
                  >
                    {record.no}
                  </Link>
                ) : (
                  '…'
                );
              },
            },
            {
              key: 'title',
              header: t('chg.tgt.title'),
              cell: (target) => recordOf(target.target_id)?.title ?? '…',
            },
            {
              key: 'seen',
              header: t('chg.tgt.seen'),
              cell: (target) => <span className="font-mono">{target.seen_ver}</span>,
            },
            {
              key: 'now',
              header: t('chg.tgt.now'),
              cell: (target) => (
                <span className="font-mono">{recordOf(target.target_id)?.version ?? '…'}</span>
              ),
            },
            {
              key: 'n',
              header: t('chg.col.changes'),
              cell: (target) => <span className="font-mono">{target.changes.length}</span>,
            },
            {
              key: 'drift',
              header: t('chg.tgt.drift'),
              cell: (target) => {
                const record = recordOf(target.target_id);
                if (!record) return '…';
                return record.version !== target.seen_ver && open ? (
                  <StatusBadge tone="warning">{t('chg.tgt.drifted')}</StatusBadge>
                ) : (
                  <span className="text-text-muted">{t('audit.none')}</span>
                );
              },
            },
            {
              key: 'view',
              header: '',
              cell: (target) => (
                <Button
                  variant="text"
                  aria-pressed={current?.target_id === target.target_id}
                  onClick={() => pick(target.target_id)}
                >
                  {t('chg.tgt.view')}
                </Button>
              ),
            },
          ]}
        />
      </section>
      <section className="mb-4 rounded-card border border-surface-border bg-surface-raised p-4">
        <h2 className="mb-1 text-xl font-bold text-text-strong">{t('chg.detail.compare')}</h2>
        <p className="mb-3 text-md text-text-muted" aria-live="polite">
          {t('chg.cmp.counts', { add: counts.add, remove: counts.remove, change: counts.change })}
        </p>
        <Tabs
          label={t('chg.cmp.mode')}
          items={[
            { id: 'side', label: t('chg.cmp.side') },
            { id: 'inline', label: t('chg.cmp.inline') },
          ]}
          value={mode}
          onChange={setMode}
        >
          <DiffView
            label={t('chg.detail.compare')}
            rows={rows}
            mode={mode}
            emptyText={t('chg.cmp.empty')}
            labels={{
              field: t('chg.cmp.field'),
              before: t('chg.cmp.old'),
              after: t('chg.cmp.new'),
              prev: t('chg.cmp.prev'),
              next: t('chg.cmp.next'),
            }}
          />
        </Tabs>
      </section>
      {request.status === '반영됨' ? (
        <RequestRechecks projectId={projectId} request={request} />
      ) : null}
      {open && (canApprove || canReject) ? (
        <section className="flex flex-col gap-3 rounded-card border border-surface-border bg-surface-raised p-4">
          {canReject ? (
            <TextareaField
              label={t('chg.reject.reason')}
              optional
              rows={2}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          ) : null}
          {confirming && canApprove ? (
            <div
              role="group"
              aria-label={t('chg.card.title')}
              className="flex flex-col gap-2 rounded-lg border border-surface-border bg-surface-raised p-4 shadow-sm"
            >
              <h3 className="text-lg font-bold text-text-strong">{t('chg.card.title')}</h3>
              <ul className="flex flex-col gap-1">
                {request.targets.map((target) => {
                  const record = recordOf(target.target_id);
                  return (
                    <li key={target.target_id}>
                      {t('chg.card.target', {
                        name: record ? `${record.no} ${record.title ?? ''}`.trim() : '…',
                        from: target.seen_ver,
                        to: target.seen_ver + 1,
                      })}
                    </li>
                  );
                })}
              </ul>
              {selfApproval ? (
                <p>
                  <StatusBadge tone="warning">{t('chg.card.self')}</StatusBadge>
                </p>
              ) : null}
              <p className="text-md text-text-muted">{t('chg.card.passkey')}</p>
              <div className="flex justify-end gap-2">
                <Button disabled={busy !== null} onClick={() => setConfirming(false)}>
                  {t('common.cancel')}
                </Button>
                <Button
                  variant="primary"
                  busy={busy === 'approve'}
                  busyLabel={t('req.approve.busy')}
                  disabled={busy !== null}
                  onClick={() => void run('approve')}
                >
                  {t('chg.card.confirm')}
                </Button>
              </div>
            </div>
          ) : null}
          {blockReason && canApprove ? (
            <p className="text-md text-text-muted">{blockReason}</p>
          ) : null}
          <div className="flex justify-end gap-2">
            {canReject ? (
              <Button
                variant="danger"
                busy={busy === 'reject'}
                busyLabel={t('req.edit.busy')}
                disabled={busy !== null}
                onClick={() => void run('reject')}
              >
                {t('chg.reject')}
              </Button>
            ) : null}
            {canApprove && !confirming ? (
              <Button
                variant="primary"
                disabled={busy !== null || !!blockReason || !known}
                onClick={() => setConfirming(true)}
              >
                {t('chg.approve')}
              </Button>
            ) : null}
          </div>
        </section>
      ) : null}
    </div>
  );
}
