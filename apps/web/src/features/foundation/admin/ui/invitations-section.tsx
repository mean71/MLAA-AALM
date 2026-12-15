import { useState } from 'react';

import { HttpError } from '../../../../shared/api/http-error';
import { problemShape } from '../../../../shared/api/problem-display';
import { useQ } from '../../../../shared/api/queries.generated';
import { t } from '../../../../shared/i18n/t';
import { formatWhen } from '../../../../shared/lib/when';
import { Button } from '../../../../shared/ui/base/button';
import { TextField, TextareaField } from '../../../../shared/ui/base/field';
import { SelectField } from '../../../../shared/ui/base/select-field';
import { StatusBadge } from '../../../../shared/ui/base/status-badge';
import { DataTable, type Column } from '../../../../shared/ui/data-grid/data-table';
import { ErrorState, StatePanel, errorMessage } from '../../../../shared/ui/state/state-panel';
import { createInvitation, revokeInvitation, useInvitationRefresh } from '../api/invitations';
import {
  DEFAULT_DUE_DAYS,
  INVITATION_STATUSES,
  INVITATION_TONE,
  MAX_DUE_DAYS,
  MEMO_MAX,
  REVOKE_REASON_MAX,
  dueDay,
  serviceDate,
  validDue,
  type Invitation,
  type InvitationStatus,
} from '../model/invitation';
import { useEditGuard } from '../../../../shared/ui/edit-guard/edit-guard';

const SIZES = [25, 50, 100] as const;

function at(value: string | undefined): string {
  return formatWhen(value);
}

/** 서버가 준 까닭 — 문제 응답의 자세한 글(없으면 제목), 연결 끊김 · 잦음은 공통 안내 */
function reasonOf(error: unknown): string {
  if (error instanceof HttpError) {
    const shape = problemShape(error);
    if (shape !== 'disconnected' && shape !== 'rate-limited' && error.status < 500) {
      return error.detail ?? error.title;
    }
  }
  return errorMessage(error);
}

/**
 * 가입 초대 탭 — 초대를 만들어 링크와 코드를 한 번 보이고, 초대마다 상태를 보고 안 쓰인 초대를 회수한다.
 * 서비스는 초대를 보내지 않는다. 목록에는 링크 · 코드의 원문도, 조직의 것도 나오지 않는다.
 */
export function InvitationsSection() {
  const [status, setStatus] = useState<InvitationStatus | ''>('');
  const [page, setPage] = useState(1);
  const [size, setSize] = useState<(typeof SIZES)[number]>(50);
  const [making, setMaking] = useState(false);
  const [made, setMade] = useState<{ link: string; code: string } | null>(null);
  const [revoking, setRevoking] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const refresh = useInvitationRefresh();
  const query: { page: number; size: (typeof SIZES)[number]; filter?: string[] } = { page, size };
  if (status) query.filter = [`status:${status}`];
  const list = useQ('Q-0040-02', { query }, { retry: false });

  if (list.isError && list.error instanceof HttpError && list.error.status === 403) {
    return <StatePanel role="alert" title={t('ops.inv.title')} message={t('ops.inv.forbidden')} />;
  }

  const columns: Column<Invitation>[] = [
    {
      key: 'memo',
      header: t('ops.inv.col.memo'),
      cell: (row) => <span className="break-words">{row.memo ?? ''}</span>,
    },
    {
      key: 'status',
      header: t('ops.inv.col.status'),
      className: 'whitespace-nowrap',
      cell: (row) => <StatusBadge tone={INVITATION_TONE[row.status]}>{row.status}</StatusBadge>,
    },
    { key: 'created', header: t('ops.inv.col.created'), cell: (row) => at(row.created_at) },
    { key: 'due', header: t('ops.inv.col.due'), cell: (row) => dueDay(row.expires_at) },
    { key: 'used', header: t('ops.inv.col.used'), cell: (row) => at(row.used_at) },
    { key: 'revoked', header: t('ops.inv.col.revoked'), cell: (row) => at(row.revoked_at) },
    {
      key: 'why',
      header: t('ops.inv.col.revokeReason'),
      cell: (row) => <span className="break-words">{row.revoke_reason ?? ''}</span>,
    },
    {
      key: 'by',
      header: t('ops.inv.col.by'),
      className: 'whitespace-nowrap',
      cell: (row) => row.issued_by ?? '',
    },
    {
      key: 'act',
      header: t('ops.inv.col.act'),
      cell: (row) =>
        row.status === '안 쓰임' && revoking !== row.id ? (
          <Button
            aria-label={t('ops.inv.revoke.open', { memo: row.memo ?? at(row.created_at) })}
            onClick={() => {
              setNotice(null);
              setRevoking(row.id);
            }}
          >
            {t('ops.inv.revoke')}
          </Button>
        ) : null,
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-3">
        <div data-design-id="PG-ADM-01:q-inv" className="w-44">
          <SelectField
            label={t('ops.inv.filter.status')}
            value={status}
            onChange={(event) => {
              setStatus(event.target.value as InvitationStatus | '');
              setPage(1);
            }}
          >
            <option value="">{t('ops.inv.filter.all')}</option>
            {INVITATION_STATUSES.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </SelectField>
        </div>
        {!making ? (
          <Button
            data-design-id="PG-ADM-01:b-inv"
            variant="primary"
            className="ml-auto"
            onClick={() => {
              setNotice(null);
              setMade(null);
              setMaking(true);
            }}
          >
            {t('ops.inv.make')}
          </Button>
        ) : null}
      </div>
      {notice ? (
        <p role="status" className="text-tone-success-fg">
          {notice}
        </p>
      ) : null}
      {making ? (
        <MakeForm
          onCancel={() => setMaking(false)}
          onDone={async (created) => {
            setMaking(false);
            setMade(created);
            setNotice(t('ops.inv.made'));
            setPage(1);
            await refresh();
          }}
        />
      ) : null}
      {made ? <Once made={made} onClose={() => setMade(null)} /> : null}
      {list.isError ? (
        <ErrorState
          error={list.error}
          title={t('ops.inv.loadError')}
          onRetry={() => void list.refetch()}
          retrying={list.isFetching}
        />
      ) : (
        <div data-design-id="PG-ADM-01:t-inv">
          <DataTable<Invitation>
            label={t('ops.inv.table')}
            stack
            columns={columns}
            rows={list.data?.items}
            rowKey={(row) => row.id}
            emptyText={status ? t('ops.inv.emptyFiltered') : t('ops.inv.empty')}
            expandedRow={(row) =>
              revoking === row.id ? (
                <RevokeForm
                  invitation={row}
                  onCancel={() => setRevoking(null)}
                  onSettled={async (done) => {
                    if (done) {
                      setRevoking(null);
                      setNotice(t('ops.inv.revoked'));
                    }
                    await refresh();
                  }}
                />
              ) : null
            }
            paging={
              list.data
                ? {
                    page,
                    size,
                    total: list.data.total,
                    showRange: true,
                    onPage: setPage,
                    sizes: SIZES,
                    onSize: (next) => {
                      setSize(next as (typeof SIZES)[number]);
                      setPage(1);
                    },
                  }
                : undefined
            }
          />
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- 만들기

function MakeForm({
  onCancel,
  onDone,
}: {
  onCancel: () => void;
  onDone: (created: { link: string; code: string }) => Promise<void>;
}) {
  const [memo, setMemo] = useState('');
  const [due, setDue] = useState(() => serviceDate(DEFAULT_DUE_DAYS));
  const [dueError, setDueError] = useState<string | undefined>();
  const guard = useEditGuard(memo.trim() !== '');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const submit = async () => {
    if (!validDue(due)) {
      setDueError(t('ops.inv.due.invalid'));
      return;
    }
    setDueError(undefined);
    setBusy(true);
    setFailure(null);
    try {
      const created = await createInvitation({ memo, expiresOn: due });
      guard.release();
      await onDone({ link: created.invitation_link, code: created.invitation_code });
    } catch (error) {
      setFailure(reasonOf(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      aria-label={t('ops.inv.make')}
      noValidate
      className="flex flex-col gap-4 rounded-card border border-surface-border bg-surface-raised p-5"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      {failure ? (
        <p role="alert" className="text-md text-tone-danger-fg">
          {t('ops.inv.make.failed')} — {failure}
        </p>
      ) : null}
      <div className="grid gap-4 tablet:grid-cols-2">
        <TextField
          data-design-id="PG-ADM-01:f-memo"
          label={t('ops.inv.memo')}
          optional
          maxLength={MEMO_MAX}
          value={memo}
          hint={t('ops.inv.memo.hint')}
          onChange={(event) => setMemo(event.target.value)}
        />
        <TextField
          data-design-id="PG-ADM-01:f-due"
          label={t('ops.inv.due')}
          type="date"
          min={serviceDate(0)}
          max={serviceDate(MAX_DUE_DAYS)}
          value={due}
          hint={t('ops.inv.due.hint')}
          error={dueError}
          onChange={(event) => setDue(event.target.value)}
        />
      </div>
      <p className="text-md text-text-muted">{t('ops.inv.make.note')}</p>
      <div className="flex flex-wrap justify-end gap-2">
        <Button
          data-design-id="PG-ADM-01:b-icancel"
          disabled={busy}
          onClick={() => guard.leave(onCancel)}
        >
          {t('common.cancel')}
        </Button>
        <Button
          data-design-id="PG-ADM-01:b-isave"
          type="submit"
          variant="primary"
          busy={busy}
          busyLabel={t('ops.inv.make.busy')}
        >
          {t('ops.inv.make.save')}
        </Button>
      </div>
    </form>
  );
}

/** 방금 만든 초대의 링크와 코드 — 이 칸을 닫으면 다시 볼 수 없다 */
function Once({ made, onClose }: { made: { link: string; code: string }; onClose: () => void }) {
  const [copied, setCopied] = useState<'done' | 'failed' | null>(null);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(
        t('ops.inv.once.copyText', { link: made.link, code: made.code }),
      );
      setCopied('done');
    } catch {
      setCopied('failed');
    }
  };
  return (
    <section
      data-design-id="PG-ADM-01:d-once"
      aria-labelledby="ops-inv-once"
      className="flex flex-col gap-3 rounded-card border border-tone-warning-fg bg-surface-raised p-5"
    >
      <h3 id="ops-inv-once" className="text-lg font-bold text-text-strong">
        {t('ops.inv.once.title')}
      </h3>
      <p className="text-md text-text-default">{t('ops.inv.once.note')}</p>
      <dl className="flex flex-col gap-2">
        <div className="flex flex-col gap-1">
          <dt className="text-md font-semibold text-text-muted">{t('ops.inv.once.link')}</dt>
          <dd className="font-mono text-md break-all text-text-strong">{made.link}</dd>
        </div>
        <div className="flex flex-col gap-1">
          <dt className="text-md font-semibold text-text-muted">{t('ops.inv.once.code')}</dt>
          <dd className="font-mono text-md break-all text-text-strong">{made.code}</dd>
        </div>
      </dl>
      {copied ? (
        <p
          role={copied === 'done' ? 'status' : 'alert'}
          className={copied === 'done' ? 'text-tone-success-fg' : 'text-tone-danger-fg'}
        >
          {copied === 'done' ? t('ops.inv.once.copied') : t('ops.inv.once.copyFailed')}
        </p>
      ) : null}
      <div className="flex flex-wrap justify-end gap-2">
        <Button onClick={onClose}>{t('ops.inv.once.close')}</Button>
        <Button data-design-id="PG-ADM-01:b-copy" variant="primary" onClick={() => void copy()}>
          {t('ops.inv.once.copy')}
        </Button>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- 회수

function RevokeForm({
  invitation,
  onCancel,
  onSettled,
}: {
  invitation: Invitation;
  onCancel: () => void;
  onSettled: (done: boolean) => Promise<void>;
}) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const revoke = async () => {
    setBusy(true);
    setFailure(null);
    try {
      await revokeInvitation(invitation.id, reason);
      await onSettled(true);
    } catch (thrown) {
      setConfirming(false);
      setFailure(reasonOf(thrown));
      // 그 사이에 쓰였거나 기한이 지났으면 지금 상태를 다시 읽어 보인다
      await onSettled(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      aria-label={t('ops.inv.revoke.form')}
      noValidate
      className="flex flex-col gap-3 p-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (!reason.trim()) {
          setError(t('ops.inv.revoke.reasonRequired'));
          return;
        }
        setError(undefined);
        setConfirming(true);
      }}
    >
      {failure ? (
        <p role="alert" className="text-md text-tone-danger-fg">
          {t('ops.inv.revoke.failed')} — {failure}
        </p>
      ) : null}
      <TextareaField
        data-design-id="PG-ADM-01:f-rwhy"
        label={t('ops.inv.revoke.reason')}
        rows={2}
        maxLength={REVOKE_REASON_MAX}
        value={reason}
        readOnly={confirming}
        error={error}
        placeholder={t('ops.inv.revoke.reason.hint')}
        onChange={(event) => setReason(event.target.value)}
      />
      {confirming ? (
        <div
          role="group"
          aria-label={t('ops.inv.revoke.ask')}
          className="flex flex-wrap items-center justify-end gap-2"
        >
          <span className="text-md text-text-strong">{t('ops.inv.revoke.ask')}</span>
          <Button disabled={busy} onClick={() => setConfirming(false)}>
            {t('ops.inv.revoke.back')}
          </Button>
          <Button
            variant="danger"
            busy={busy}
            busyLabel={t('ops.inv.revoke.busy')}
            onClick={() => void revoke()}
          >
            {t('ops.inv.revoke.confirm')}
          </Button>
        </div>
      ) : (
        <div className="flex flex-wrap justify-end gap-2">
          <Button data-design-id="PG-ADM-01:b-rcancel" onClick={onCancel}>
            {t('ops.inv.revoke.cancel')}
          </Button>
          <Button data-design-id="PG-ADM-01:b-rsave" type="submit" variant="primary">
            {t('ops.inv.revoke')}
          </Button>
        </div>
      )}
    </form>
  );
}
