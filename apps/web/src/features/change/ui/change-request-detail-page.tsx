import { useChangeRefresh } from '../api/refresh';
import { useSeenRecords, useTargetRecords } from '../api/target-records';
import { useQ } from '../../../shared/api/queries.generated';

import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';

import { HttpError } from '../../../shared/api/http-error';
import { isImpactChanged, problemShape } from '../../../shared/api/problem-display';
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
  kindName,
  lineLookup,
  statusTone,
  changedValueText,
  type ChangeTarget,
  type LineLookup,
  recordPath,
} from '../model/change-requests';
import { useRecordNames } from '../api/record-names';
import { approveAndApply, rejectChange } from '../api/change-requests';
import { blockedEffect, useImpactPreview } from '../api/impact-preview';
import { formatWhen } from '../../../shared/lib/when';
import { ImpactPreviewPanel, computedTime } from './impact-preview-panel';
import { RequestRechecks } from './request-rechecks';

/**
 * 대상 기록 하나의 비교 자리 — 칸은 표시 이름, 줄은 「수용 기준 1-2」(본 버전 · 지금 버전에서 찾음), 값은 사람이 읽는 글.
 * 줄의 차례는 줄 이름 차례(같은 줄의 칸끼리 모인다).
 */
function diffRows(
  target: ChangeTarget,
  lines: LineLookup,
  names: (id: string) => string | undefined,
): DiffRow[] {
  const rows = target.changes.map((change) => ({
    id: `${change.path.array ?? ''}#${change.path.line_id ?? change.path.client_line_key ?? ''}#${change.path.field ?? ''}`,
    label: changeFieldName(change, t, lines),
    before: changedValueText(change.path.field, change.old, names),
    after: changedValueText(change.path.field, change.new_value, names),
    line: change.path.array ? 1 : 0,
  }));
  // 머리의 칸이 먼저, 줄은 줄 이름 차례
  return rows
    .sort((a, b) => a.line - b.line || a.label.localeCompare(b.label, 'ko', { numeric: true }))
    .map(({ id, label, before, after }) => ({ id, label, before, after }));
}

/** 기록 응답의 값 묶음 — 생성기가 빈 object 형을 생략해 따로 읽는다 */
function valuesOf(record: object | undefined): Readonly<Record<string, unknown>> | undefined {
  return (record as { field_values?: Record<string, unknown> } | undefined)?.field_values;
}

function failureText(error: unknown, kind: 'approve' | 'reject'): string {
  const shape = error instanceof HttpError ? problemShape(error) : null;
  if (shape === 'action-blocked') return t('chg.act.forbidden');
  if (shape === 'stale-version' || shape === 'state-conflict') return t('chg.act.stale');
  if (shape === 'form-error' && error instanceof HttpError && error.detail) return error.detail;
  return t(kind === 'approve' ? 'chg.approve.failed' : 'chg.reject.failed');
}

/**
 * 변경 요청 상세 — 요청 · 대상 기록 · 비교 · 영향과 판단 · 단추. 대상을 다 본 뒤 승인 카드에서 패스키로 승인(반영)하거나 반려한다.
 * 열린 요청은 승인하면 생길 재확인을 미리 보이고, 승인은 그 본 영향 범위에 묶어 보낸다(그사이 바뀌면 띠와 다시 읽기).
 * 반영된 요청은 그 반영이 낳은 재확인 대상을 보인다. 승인 판단에 걸리는 것은 서버 조회가 없어 두지 않는다.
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
  const seenRecords = useSeenRecords(
    query.data?.targets?.flatMap((target) =>
      target.target_id && target.seen_ver
        ? [{ target_id: target.target_id, seen_ver: target.seen_ver }]
        : [],
    ) ?? [],
  );
  const names = useRecordNames(projectId);
  const [picked, setPicked] = useState<string | null>(null);
  const [seen, setSeen] = useState<ReadonlySet<string>>(new Set());
  const [mode, setMode] = useState<DiffMode>('side');
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState<'approve' | 'reject' | null>(null);
  const [reason, setReason] = useState('');
  const [failure, setFailure] = useState<string | null>(null);
  const requestKey = useRef<string | null>(null);
  const [impactPage, setImpactPage] = useState(1);
  const preview = useImpactPreview(changeRequestId, impactPage, {
    enabled: query.data?.status === '열림',
  });
  const impact = preview.data;
  /** 사람이 본 영향 범위 — 이것과 지금 계산이 다르면 달라짐 띠를 보인다 */
  const [base, setBase] = useState<{ fingerprint: string; rows: number } | null>(null);
  const [impactRejected, setImpactRejected] = useState(false);
  if (impact && base === null) {
    setBase({ fingerprint: impact.fingerprint, rows: impact.first.rows });
  }
  const changed =
    impact && base && (impactRejected || impact.fingerprint !== base.fingerprint)
      ? { from: base.rows, to: impact.first.rows }
      : null;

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
  const impactBlock = impact
    ? blockedEffect(impact)
    : preview.isError
      ? t('imp.reason.failed')
      : t('imp.reason.loading');
  const blockReason = unseen
    ? t('chg.approve.unseen', { n: unseen })
    : mixed
      ? t('chg.approve.mixed')
      : drifted
        ? t('chg.approve.drifted', { n: drifted })
        : impactBlock;
  const rows = current
    ? diffRows(
        current,
        lineLookup(
          valuesOf(seenRecords[targetIds.indexOf(current.target_id)]?.data),
          valuesOf(recordOf(current.target_id)),
        ),
        names,
      )
    : [];
  const counts = diffCounts(rows);

  const pick = (id: string) => {
    if (current) setSeen(new Set([...viewed, id]));
    setPicked(id);
  };
  const run = async (kind: 'approve' | 'reject') => {
    setBusy(kind);
    setFailure(null);
    requestKey.current ??= crypto.randomUUID();
    const seenImpact = impact;
    if (kind === 'approve' && seenImpact) {
      // 지금 보이는 영향 범위를 보고 누른 것이다 — 띠를 거둔다
      setBase({ fingerprint: seenImpact.fingerprint, rows: seenImpact.first.rows });
      setImpactRejected(false);
    }
    try {
      if (kind === 'approve') {
        if (!seenImpact) throw new Error('영향 범위를 읽기 전에는 승인하지 않는다');
        await approveAndApply(
          projectId,
          changeRequestId,
          requestKey.current,
          seenImpact.fingerprint,
        );
      } else {
        await rejectChange(changeRequestId, reason, requestKey.current);
      }
      requestKey.current = null;
      void refresh();
      const notice =
        kind === 'reject'
          ? t('chg.reject.done')
          : seenImpact && seenImpact.first.rows > 0
            ? t('imp.approve.done', { n: seenImpact.first.rows })
            : t('chg.approve.done');
      void navigate(`/projects/${projectId}/changes`, { state: { notice } });
    } catch (error) {
      if (error instanceof HttpError && error.status !== 0) {
        requestKey.current = null;
      }
      if (kind === 'approve' && error instanceof HttpError && isImpactChanged(error)) {
        // 본 뒤 영향 범위가 바뀌었다 — 카드는 연 채 다시 계산해 달라진 수를 띠로 보인다
        setImpactRejected(true);
        void preview.refetch();
      } else {
        setFailure(failureText(error, kind));
        setConfirming(false);
      }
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
        titleDesignId="PG-CHG-02:title"
        title={t('chg.detail.title', { when: formatWhen(request.change_request_at) })}
        actions={
          <span data-design-id="PG-CHG-02:st">
            <StatusBadge tone={statusTone(request.status)}>{request.status}</StatusBadge>
          </span>
        }
      />
      <dl className="mb-4 grid gap-x-4 gap-y-2 rounded-card border border-surface-border bg-surface-raised p-4 text-lg tablet:grid-cols-[max-content_1fr]">
        <dt className="text-text-muted">{t('chg.detail.who')}</dt>
        <dd className="text-text-strong" data-design-id="PG-CHG-02:who">
          {personLabel(people, request.acc_id, meId)} · {formatWhen(request.change_request_at)}
        </dd>
        <dt className="text-text-muted">{t('chg.col.reason')}</dt>
        <dd className="text-text-strong" data-design-id="PG-CHG-02:why">
          {request.reason || t('chg.cmp.empty')}
        </dd>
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
      <section className="mb-4" data-design-id="PG-CHG-02:t-tgt">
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
              cell: (target) => {
                const kind = recordOf(target.target_id)?.kind;
                return <span className="whitespace-nowrap">{kind ? kindName(kind) : '…'}</span>;
              },
            },
            {
              key: 'no',
              header: t('chg.tgt.no'),
              cell: (target) => {
                const record = recordOf(target.target_id);
                if (!record) return '…';
                const to = recordPath(projectId, record.kind, target.target_id);
                return to ? (
                  <Link to={to} className="font-mono whitespace-nowrap text-text-link underline">
                    {record.no}
                  </Link>
                ) : (
                  <span className="font-mono whitespace-nowrap">{record.no}</span>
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
                  <span className="whitespace-nowrap text-text-muted">{t('audit.none')}</span>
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
      <section
        data-design-id="PG-CHG-02:d-cmp"
        className="mb-4 rounded-card border border-surface-border bg-surface-raised p-4"
      >
        <h2 className="mb-1 text-xl font-bold text-text-strong">{t('chg.detail.compare')}</h2>
        <p
          className="mb-3 text-md text-text-muted"
          aria-live="polite"
          data-design-id="PG-CHG-02:n-diff"
        >
          {t('chg.cmp.counts', { add: counts.add, remove: counts.remove, change: counts.change })}
        </p>
        <div data-design-id="PG-CHG-02:mode">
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
        </div>
      </section>
      {open ? (
        <div data-design-id="PG-CHG-02:t-imp">
          <ImpactPreviewPanel
            projectId={projectId}
            preview={impact}
            error={preview.error}
            fetching={preview.isFetching}
            onRecalc={() => void preview.refetch()}
            onPage={setImpactPage}
            changed={changed}
          />
        </div>
      ) : null}
      {request.status === '반영됨' ? (
        <div data-design-id="PG-CHG-02:t-flag">
          <RequestRechecks projectId={projectId} request={request} />
        </div>
      ) : null}
      {open && (canApprove || canReject) ? (
        <section className="flex flex-col gap-3 rounded-card border border-surface-border bg-surface-raised p-4">
          {canReject ? (
            <TextareaField
              data-design-id="PG-CHG-02:memo"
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
              {impact ? (
                <p className="text-md text-text-strong">
                  {t('imp.card', {
                    n: impact.first.rows,
                    m: impact.later.records,
                    time: computedTime(impact),
                  })}
                </p>
              ) : null}
              {changed ? (
                <p role="alert" className="text-md text-tone-warning-fg">
                  {t('imp.changed', { from: changed.from, to: changed.to })}
                </p>
              ) : null}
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
                  disabled={busy !== null || preview.isFetching || !!blockReason}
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
                data-design-id="PG-CHG-02:b-no"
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
                data-design-id="PG-CHG-02:b-ok"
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
