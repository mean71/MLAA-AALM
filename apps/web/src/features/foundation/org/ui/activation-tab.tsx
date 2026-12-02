import { useQ } from '../../../../shared/api/queries.generated';

import { useRef, useState } from 'react';

import { HttpError } from '../../../../shared/api/http-error';
import { t } from '../../../../shared/i18n/t';
import { Button } from '../../../../shared/ui/base/button';
import { Checkbox, SelectField, TextField } from '../../../../shared/ui/base/field';
import { StatusBadge } from '../../../../shared/ui/base/status-badge';
import { DataTable, type Column } from '../../../../shared/ui/data-grid/data-table';
import { Icon } from '../../../../shared/ui/icon/icon';
import { ErrorState } from '../../../../shared/ui/state/state-panel';
import {
  linkMember,
  resendCode,
  revokeCode,
  unlinkAccount,
  useLinkableMembers,
} from '../api/members';
import { accountState } from '../model/accounts';
import { CODE_TONE, codeState, resendTarget, type CodeRow } from '../model/codes';
import type { AccountDetail } from '../model/grants';
import { Item, day } from './member-info';
import { keepsRequestKey, serverReason, type Permission } from './server-reason';

const PAGE_SIZES = [25, 50, 100] as const;
type PageSize = (typeof PAGE_SIZES)[number];

type Notice = { tone: 'ok' | 'bad'; text: string } | null;

function NoticeLine({ notice }: { notice: Notice }) {
  if (!notice) {
    return null;
  }
  return notice.tone === 'ok' ? (
    <p role="status" className="text-tone-success-fg">
      {notice.text}
    </p>
  ) : (
    <p role="alert" className="flex items-center gap-2 text-tone-danger-fg">
      <Icon name="alert" size="sm" />
      {notice.text}
    </p>
  );
}

function when(value: string | undefined): string {
  return value
    ? new Date(value).toLocaleString('ko-KR', { dateStyle: 'short', timeStyle: 'short' })
    : t('org.info.none');
}

/** 한 번 확인 — 그 자리에 묻고 [하기] · [취소] */
function Ask({
  text,
  action,
  busy,
  onYes,
  onNo,
}: {
  text: string;
  action: string;
  busy: boolean;
  onYes: () => void;
  onNo: () => void;
}) {
  return (
    <div role="group" aria-label={text} className="flex flex-wrap items-center gap-2">
      <span className="text-md text-text-strong">{text}</span>
      <Button variant="danger" busy={busy} busyLabel={t('org.issue.busy')} onClick={onYes}>
        {action}
      </Button>
      <Button disabled={busy} onClick={onNo}>
        {t('common.cancel')}
      </Button>
    </div>
  );
}

/** 쓰기를 한 번 실행하고 결과를 알린다 — 응답을 못 받았으면 같은 요청 번호로 다시 보낸다 */
function useWrite(onChanged: () => Promise<void>) {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const requestKey = useRef<string | null>(null);
  const run = async (work: (key: string) => Promise<void>, done: string, failed: string) => {
    setBusy(true);
    setNotice(null);
    requestKey.current ??= crypto.randomUUID();
    try {
      await work(requestKey.current);
      requestKey.current = null;
      await onChanged();
      setNotice({ tone: 'ok', text: done });
      return true;
    } catch (error) {
      if (!keepsRequestKey(error)) {
        requestKey.current = null;
      }
      setNotice({ tone: 'bad', text: serverReason(error, failed) });
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, notice, setNotice, run };
}

/** 구성원 연결 — 지금 연결 상태와 연결 해제 */
function LinkSection({
  account,
  canLink,
  onChanged,
}: {
  account: AccountDetail;
  canLink: Permission;
  onChanged: () => Promise<void>;
}) {
  const { busy, notice, setNotice, run } = useWrite(onChanged);
  const [asking, setAsking] = useState(false);
  const state = accountState(account);
  const blocked =
    canLink === false ? t('org.link.blocked') : canLink === null ? t('org.link.unknown') : null;

  return (
    <section
      aria-label={t('org.link.title')}
      className="flex flex-col gap-3 rounded-card border border-surface-border bg-surface-raised p-4"
    >
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-lg font-bold text-text-strong">{t('org.link.title')}</h2>
        {account.linked && !asking ? (
          <div className="ml-auto flex items-center gap-3">
            {blocked ? (
              <span id="unlink-blocked" className="text-md text-text-muted">
                {blocked}
              </span>
            ) : null}
            <Button
              disabled={canLink !== true}
              aria-describedby={blocked ? 'unlink-blocked' : undefined}
              onClick={() => {
                setNotice(null);
                setAsking(true);
              }}
            >
              {t('org.link.unlink')}
            </Button>
          </div>
        ) : null}
      </div>
      <NoticeLine notice={notice} />
      {asking ? (
        <Ask
          text={t('org.link.unlink.ask')}
          action={t('org.link.unlink')}
          busy={busy}
          onYes={() =>
            void run(
              (key) => unlinkAccount(account.id, key),
              t('org.link.unlink.done'),
              t('org.link.unlink.failed'),
            ).then((ok) => ok && setAsking(false))
          }
          onNo={() => setAsking(false)}
        />
      ) : null}
      <dl className="flex flex-col gap-3">
        <Item name={t('org.link.state')}>
          {account.linked && account.member_name
            ? t('org.link.linked', { name: account.member_name })
            : account.unlinked_at
              ? t('org.link.unlinkedAt', { at: day(account.unlinked_at) })
              : t('org.link.none')}
        </Item>
      </dl>
      {state === 'pending' ? (
        <p className="text-md text-text-muted">{t('org.link.pending')}</p>
      ) : null}
      {!account.linked && !account.retired_at ? (
        <RelinkForm
          canLink={canLink}
          busy={busy}
          onLink={(memberId) =>
            run(
              (key) => linkMember(account.id, memberId, key),
              t('org.link.done'),
              t('org.link.failed'),
            )
          }
        />
      ) : null}
    </section>
  );
}

/**
 * 다시 연결 — 연결이 없는 계정에 구성원을 고르고(이어진 계정이 없는 구성원이 위에), 다른 길로 본인을
 * 확인했다는 표시를 켠 뒤 잇는다. 활성화 링크는 구성원 이메일로 간다(발급과 같음).
 * 서버는 이 계정의 할당이 내가 줄 수 있는 범위 안인지 본다.
 */
function RelinkForm({
  canLink,
  busy,
  onLink,
}: {
  canLink: Permission;
  busy: boolean;
  onLink: (memberId: string) => Promise<boolean>;
}) {
  const [typed, setTyped] = useState('');
  const [q, setQ] = useState('');
  const members = useLinkableMembers(q, canLink === true);
  const [memberId, setMemberId] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const items = members.data?.items ?? [];
  const more = (members.data?.total ?? 0) > items.length;
  const blocked =
    canLink === false ? t('org.link.blocked') : canLink === null ? t('org.link.unknown') : null;
  return (
    <form
      aria-label={t('org.link.form')}
      className="flex flex-col gap-3 border-t border-surface-divider pt-3"
      onSubmit={(event) => {
        event.preventDefault();
        void onLink(memberId).then((ok) => {
          if (ok) {
            setMemberId('');
            setConfirmed(false);
          }
        });
      }}
    >
      {members.isError ? (
        <ErrorState
          error={members.error}
          title={t('org.link.members.failed')}
          onRetry={() => void members.refetch()}
          retrying={members.isFetching}
        />
      ) : null}
      {more || q ? (
        <div className="flex flex-wrap items-end gap-2">
          <TextField
            label={t('org.link.members.find')}
            type="search"
            maxLength={200}
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
          />
          <Button
            onClick={() => {
              setQ(typed.trim());
              setMemberId('');
            }}
          >
            {t('org.link.members.findSubmit')}
          </Button>
        </div>
      ) : null}
      <SelectField
        label={t('org.link.member')}
        value={memberId}
        disabled={canLink !== true || !members.data}
        onChange={(event) => setMemberId(event.target.value)}
      >
        <option value="">{t('org.link.member.pick')}</option>
        {items.map((item) => (
          <option key={item.id} value={item.id}>
            {item.linked
              ? t('org.link.member.optionLinked', { name: item.name, email: item.email ?? '' })
              : t('org.link.member.option', { name: item.name, email: item.email ?? '' })}
          </option>
        ))}
      </SelectField>
      {more ? (
        <p className="text-md text-text-muted">
          {t('org.link.members.more', { n: items.length, total: members.data?.total ?? 0 })}
        </p>
      ) : null}
      <Checkbox
        label={t('org.link.confirm')}
        checked={confirmed}
        disabled={canLink !== true}
        onChange={(event) => setConfirmed(event.target.checked)}
      />
      <p className="text-md text-text-muted">{t('org.link.mail')}</p>
      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="submit"
          variant="primary"
          busy={busy}
          busyLabel={t('org.issue.busy')}
          disabled={canLink !== true || !memberId || !confirmed}
          aria-describedby={blocked ? 'link-blocked' : undefined}
        >
          {t('org.link.submit')}
        </Button>
        {blocked ? (
          <span id="link-blocked" className="text-md text-text-muted">
            {blocked}
          </span>
        ) : null}
      </div>
    </form>
  );
}

/** 활성화 코드 — 이 계정에 낸 코드와 쓴 기록. 같은 권한의 관리자 누구나 다시 보내기 · 철회 */
function CodesSection({
  account,
  canLink,
  onChanged,
}: {
  account: AccountDetail;
  canLink: Permission;
  onChanged: () => Promise<void>;
}) {
  const [page, setPage] = useState(1);
  const [size, setSize] = useState<PageSize>(50);
  const codes = useQ(
    'Q-0019-05',
    { path: { account_id: account.id }, query: { page, size, sort: '-expires_at' } },
    { enabled: canLink === true, retry: false },
  );
  const { busy, notice, setNotice, run } = useWrite(onChanged);
  const [asking, setAsking] = useState<string | null>(null);
  const target = codes.data && account.linked ? resendTarget(codes.data.items) : null;
  const resendBlocked =
    canLink === false
      ? t('org.link.blocked')
      : canLink === null
        ? t('org.link.unknown')
        : canLink === undefined
          ? null
          : !account.linked
            ? t('org.code.resend.noLink')
            : codes.data && !target
              ? codes.data.items.some((code) => code.used_at)
                ? t('org.code.resend.used')
                : t('org.code.resend.none')
              : null;

  const columns: ReadonlyArray<Column<CodeRow>> = [
    {
      key: 'state',
      header: t('org.code.col.state'),
      cell: (code) => {
        const state = codeState(code);
        return <StatusBadge tone={CODE_TONE[state]}>{t(`org.code.state.${state}`)}</StatusBadge>;
      },
    },
    {
      key: 'delivery',
      header: t('org.code.col.delivery'),
      cell: (code) =>
        code.delivery === '링크 메일' && code.mail_state
          ? `${code.delivery} · ${code.mail_state}`
          : code.delivery,
    },
    {
      key: 'expires',
      header: t('org.code.col.expires'),
      cell: (code) => <span className="whitespace-nowrap">{when(code.expires_at)}</span>,
    },
    {
      key: 'device',
      header: t('org.code.col.device'),
      cell: (code) => code.used_device ?? <span className="text-text-muted">—</span>,
    },
    {
      key: 'used',
      header: t('org.code.col.used'),
      cell: (code) =>
        code.used_at ? (
          <span className="whitespace-nowrap">{when(code.used_at)}</span>
        ) : (
          <span className="text-text-muted">—</span>
        ),
    },
    {
      key: 'actions',
      header: t('org.users.col.actions'),
      cell: (code) =>
        codeState(code) !== 'waiting' ? null : asking === code.id ? (
          <Ask
            text={t('org.code.revoke.ask')}
            action={t('org.code.revoke')}
            busy={busy}
            onYes={() =>
              void run(
                (key) => revokeCode(code.id, key),
                t('org.code.revoke.done'),
                t('org.code.revoke.failed'),
              ).then((ok) => ok && setAsking(null))
            }
            onNo={() => setAsking(null)}
          />
        ) : (
          <Button
            variant="text"
            disabled={busy}
            onClick={() => {
              setNotice(null);
              setAsking(code.id);
            }}
          >
            {t('org.code.revoke')}
          </Button>
        ),
    },
  ];

  const forbidden =
    codes.isError &&
    codes.error instanceof HttpError &&
    (codes.error.status === 403 || codes.error.status === 404);

  return (
    <section aria-label={t('org.code.title')} className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-lg font-bold text-text-strong">{t('org.code.title')}</h2>
        <div className="ml-auto flex items-center gap-3">
          {resendBlocked ? (
            <span id="resend-blocked" className="text-md text-text-muted">
              {resendBlocked}
            </span>
          ) : null}
          <Button
            disabled={target === null || canLink !== true || busy}
            busy={busy && asking === null}
            busyLabel={t('org.issue.busy')}
            aria-describedby={resendBlocked ? 'resend-blocked' : undefined}
            onClick={() => {
              if (target) {
                void run(
                  (key) => resendCode(target.id, key),
                  t('org.code.resend.done'),
                  t('org.code.resend.failed'),
                );
              }
            }}
          >
            {t('org.code.resend')}
          </Button>
        </div>
      </div>
      <p className="text-md text-text-muted">{t('org.code.mine')}</p>
      <NoticeLine notice={notice} />
      {canLink === false || forbidden ? (
        <p className="text-md text-text-muted">{t('org.code.forbidden')}</p>
      ) : codes.isError ? (
        <ErrorState
          error={codes.error}
          title={t('org.code.error')}
          onRetry={() => void codes.refetch()}
          retrying={codes.isFetching}
        />
      ) : (
        <DataTable
          label={t('org.code.table')}
          columns={columns}
          rows={codes.data?.items}
          rowKey={(code) => code.id}
          emptyText={t('org.code.empty')}
          paging={
            codes.data
              ? {
                  page,
                  size,
                  total: codes.data.total,
                  onPage: setPage,
                  sizes: PAGE_SIZES,
                  onSize: (next) => {
                    setSize(PAGE_SIZES.find((item) => item === next) ?? 50);
                    setPage(1);
                  },
                }
              : undefined
          }
        />
      )}
    </section>
  );
}

/**
 * 활성화 코드 · 로그인 수단 — 구성원 연결 상태와 연결 해제, 이 계정에 낸 활성화 코드.
 * 새 구성원 연결(구성원 목록 조회가 없음)과 로그인 수단 목록(조회가 없음)은 두지 않는다.
 */
export function ActivationTab({
  account,
  canLink,
  onChanged,
}: {
  account: AccountDetail;
  canLink: Permission;
  onChanged: () => Promise<void>;
}) {
  return (
    <div className="flex flex-col gap-4">
      <LinkSection account={account} canLink={canLink} onChanged={onChanged} />
      <CodesSection account={account} canLink={canLink} onChanged={onChanged} />
    </div>
  );
}
