import { useRef, useState } from 'react';
import { HttpError } from '../../../../shared/api/http-error';
import { problemShape } from '../../../../shared/api/problem-display';
import { t, type MessageKey } from '../../../../shared/i18n/t';
import { Button } from '../../../../shared/ui/base/button';
import { TextField } from '../../../../shared/ui/base/field';
import { NavTabs } from '../../../../shared/ui/base/nav-tabs';
import { DataTable, type Column } from '../../../../shared/ui/data-grid/data-table';
import { Icon } from '../../../../shared/ui/icon/icon';
import { PageHead } from '../../../../shared/ui/page-head/page-head';
import { ErrorState, errorMessage } from '../../../../shared/ui/state/state-panel';
import {
  addMyPasskey,
  DeviceCeremonyError,
  removeMyPasskey,
  useMyPasskeys,
  useRefreshMyPasskeys,
} from '../api/my-passkeys';
import {
  activePasskeys,
  canRemove,
  passkeyChanges,
  type MyPasskey,
  type PasskeyChange,
} from '../model/my-passkeys';
import { useSession } from '../model/session';

const KIND_LABEL: Readonly<Record<string, MessageKey>> = {
  소유자: 'account.kind.owner',
  작업: 'account.kind.issued',
  '서비스 관리자': 'account.kind.admin',
};

type Notice = { tone: 'ok' | 'bad'; text: string } | null;

function when(value: string | undefined): string {
  return value
    ? new Date(value).toLocaleString('ko-KR', { dateStyle: 'medium', timeStyle: 'short' })
    : t('me.key.neverUsed');
}

function nameOf(item: MyPasskey): string {
  return item.label ?? t('me.key.noName');
}

function kindOf(item: MyPasskey): string {
  return item.synced ? t('me.key.kind.synced') : t('me.key.kind.device');
}

/** 실패의 까닭 — 기기 창을 마치지 못함 · 다시 확인을 마치지 못함 · 서버가 준 까닭 */
function failure(error: unknown, fallback: string): string {
  if (error instanceof DeviceCeremonyError) {
    return t(
      error.reason === 'cancelled'
        ? 'me.key.add.cancelled'
        : error.reason === 'exists'
          ? 'me.key.add.exists'
          : 'me.key.add.deviceFailed',
    );
  }
  if (error instanceof DOMException) {
    return t('me.key.confirmFailed');
  }
  if (error instanceof HttpError) {
    const shape = problemShape(error);
    if (shape === 'disconnected' || shape === 'rate-limited') {
      return errorMessage(error);
    }
    if (error.status >= 400 && error.status < 500) {
      return error.detail ?? error.title;
    }
  }
  return fallback;
}

function NoticeLine({ notice }: { notice: Notice }) {
  if (!notice) {
    return null;
  }
  return notice.tone === 'ok' ? (
    <p role="status" className="text-md text-tone-success-fg">
      {notice.text}
    </p>
  ) : (
    <p role="alert" className="flex items-center gap-2 text-md text-tone-danger-fg">
      <Icon name="alert" size="sm" />
      {notice.text}
    </p>
  );
}

/** 패스키 더하기 — 표 위에 펼친다(창을 띄우지 않음). 다시 확인 → 기기 창 → 저장 */
function AddPasskey({ onDone, onClose }: { onDone: () => Promise<void>; onClose: () => void }) {
  const [label, setLabel] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestKey = useRef<string | null>(null);
  const go = async () => {
    setBusy(true);
    setError(null);
    requestKey.current ??= crypto.randomUUID();
    try {
      await addMyPasskey(label, requestKey.current);
      requestKey.current = null;
      await onDone();
    } catch (failed) {
      // 서버까지 가지 못한 실패(연결 끊김)만 같은 요청 번호로 다시 보낸다
      if (!(failed instanceof HttpError && failed.status === 0)) {
        requestKey.current = null;
      }
      setError(failure(failed, t('me.key.add.failed')));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section
      aria-label={t('me.key.add.title')}
      data-design-id="PG-ME-01-D2:title"
      className="flex flex-col gap-3 rounded-card border border-surface-border bg-surface-raised p-4"
    >
      <h3 className="text-lg font-bold text-text-strong">{t('me.key.add.title')}</h3>
      <ul
        data-design-id="PG-ME-01-D2:d-info"
        className="flex list-disc flex-col gap-1 pl-5 text-md leading-body text-text-default"
      >
        <li>{t('me.key.add.info.confirm')}</li>
        <li>{t('me.key.add.info.device')}</li>
        <li>{t('me.key.add.info.shown')}</li>
        <li>{t('me.key.add.info.pin')}</li>
      </ul>
      <TextField
        label={t('me.key.add.label')}
        optional
        maxLength={200}
        value={label}
        disabled={busy}
        hint={t('me.key.add.label.hint')}
        onChange={(event) => setLabel(event.target.value)}
      />
      {error ? (
        <p role="alert" className="flex items-center gap-2 text-md text-tone-danger-fg">
          <Icon name="alert" size="sm" />
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button
          data-design-id="PG-ME-01-D2:b-go"
          variant="primary"
          busy={busy}
          busyLabel={t('me.key.add.busy')}
          onClick={() => void go()}
        >
          {t('me.key.add.go')}
        </Button>
        <Button data-design-id="PG-ME-01-D2:b-cancel" disabled={busy} onClick={onClose}>
          {t('common.cancel')}
        </Button>
      </div>
    </section>
  );
}

/** 지우기 확인 — 표 아래에 한 번 묻는다: 무엇이 지워지고 몇 개가 남는지 */
function RemoveAsk({
  target,
  remaining,
  busy,
  onYes,
  onNo,
}: {
  target: MyPasskey;
  remaining: number;
  busy: boolean;
  onYes: () => void;
  onNo: () => void;
}) {
  const text = t('me.key.remove.ask', { name: nameOf(target), left: remaining });
  return (
    <div
      role="group"
      aria-label={text}
      className="flex flex-col gap-2 rounded-card border border-tone-danger-border bg-surface-raised p-3"
    >
      <p className="text-md text-text-strong">{text}</p>
      <p className="text-md text-text-muted">{t('me.key.remove.confirm')}</p>
      <div className="flex flex-wrap gap-2">
        <Button variant="danger" busy={busy} busyLabel={t('me.key.remove.busy')} onClick={onYes}>
          {t('me.key.remove')}
        </Button>
        <Button disabled={busy} onClick={onNo}>
          {t('common.cancel')}
        </Button>
      </div>
    </div>
  );
}

/**
 * 내 계정 › 보안 설정 — 내 패스키(기기 이름 · 종류 · 등록한 때 · 마지막으로 쓴 때)를 보고, 이미 등록된 패스키로
 * 다시 확인한 뒤 더하거나 지운다. 마지막 하나는 지울 수 없다. 더하고 지운 일은 바뀐 일에 남는다.
 */
export function SecurityPage() {
  const { me } = useSession();
  const passkeys = useMyPasskeys();
  const refresh = useRefreshMyPasskeys();
  const [adding, setAdding] = useState(false);
  const [asking, setAsking] = useState<MyPasskey | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const removeKey = useRef<string | null>(null);

  const items = passkeys.data?.items;
  const active = items ? activePasskeys(items) : undefined;
  const removable = items ? canRemove(items) : false;

  const remove = async (target: MyPasskey) => {
    setBusy(true);
    setNotice(null);
    removeKey.current ??= crypto.randomUUID();
    try {
      await removeMyPasskey(target.id, removeKey.current);
      removeKey.current = null;
      setAsking(null);
      await refresh();
      setNotice({ tone: 'ok', text: t('me.key.remove.done') });
    } catch (failed) {
      if (!(failed instanceof HttpError && failed.status === 0)) {
        removeKey.current = null;
      }
      setNotice({ tone: 'bad', text: failure(failed, t('me.key.remove.failed')) });
    } finally {
      setBusy(false);
    }
  };

  const keyColumns: Column<MyPasskey>[] = [
    {
      key: 'name',
      header: t('me.key.col.name'),
      cell: (row) => <span className="font-semibold text-text-strong">{nameOf(row)}</span>,
    },
    { key: 'kind', header: t('me.key.col.kind'), cell: kindOf },
    { key: 'added', header: t('me.key.col.added'), cell: (row) => when(row.added_at) },
    { key: 'used', header: t('me.key.col.used'), cell: (row) => when(row.last_used) },
    {
      key: 'act',
      header: t('me.key.col.act'),
      cell: (row) =>
        removable ? (
          <Button
            variant="text"
            aria-label={t('me.key.remove.of', { name: nameOf(row) })}
            disabled={busy}
            onClick={() => {
              setNotice(null);
              setAsking(row);
            }}
          >
            {t('me.key.remove')}
          </Button>
        ) : (
          <span className="text-md text-text-muted">{t('me.key.remove.last')}</span>
        ),
    },
  ];

  const changeColumns: Column<PasskeyChange>[] = [
    { key: 'at', header: t('me.log.col.at'), cell: (row) => when(row.at) },
    {
      key: 'what',
      header: t('me.log.col.what'),
      cell: (row) =>
        t(row.what === 'added' ? 'me.log.added' : 'me.log.removed', { name: nameOf(row.passkey) }),
    },
  ];

  return (
    <div className="mx-auto flex w-full max-w-240 flex-col">
      <PageHead title={t('me.title')} titleDesignId="PG-ME-01:title" />
      {me ? (
        <p data-design-id="PG-ME-01:d-acc" className="-mt-2 mb-4 text-md text-text-muted">
          {[
            me.member_name,
            me.kind && KIND_LABEL[me.kind] ? t(KIND_LABEL[me.kind]) : null,
            me.org_name,
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
      ) : null}
      <NavTabs label={t('me.tabs')} items={[{ to: '/me/security', label: t('me.tab.security') }]} />
      {passkeys.isError ? (
        <ErrorState
          error={passkeys.error}
          title={t('me.error')}
          onRetry={() => void passkeys.refetch()}
          retrying={passkeys.isFetching}
        />
      ) : (
        <div className="flex flex-col gap-8">
          <section aria-labelledby="me-keys" className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <h2 id="me-keys" className="text-xl font-bold text-text-strong">
                {t('me.key.title')}
              </h2>
              {!adding ? (
                <Button
                  data-design-id="PG-ME-01-T2:b-addkey"
                  className="ml-auto"
                  disabled={!items}
                  onClick={() => {
                    setNotice(null);
                    setAsking(null);
                    setAdding(true);
                  }}
                >
                  <Icon name="key" size="sm" />
                  {t('me.key.add')}
                </Button>
              ) : null}
            </div>
            <p className="text-md leading-body text-text-muted">{t('me.key.help')}</p>
            {adding ? (
              <AddPasskey
                onClose={() => setAdding(false)}
                onDone={async () => {
                  setAdding(false);
                  await refresh();
                  setNotice({ tone: 'ok', text: t('me.key.add.done') });
                }}
              />
            ) : null}
            <NoticeLine notice={notice} />
            <div data-design-id="PG-ME-01-T2:t-key">
              <DataTable
                label={t('me.key.title')}
                columns={keyColumns}
                rows={active}
                rowKey={(row) => row.id}
                emptyText={t('me.key.empty')}
                stack
              />
            </div>
            {asking && active ? (
              <RemoveAsk
                target={asking}
                remaining={active.length - 1}
                busy={busy}
                onYes={() => void remove(asking)}
                onNo={() => setAsking(null)}
              />
            ) : null}
          </section>
          <section aria-labelledby="me-log" className="flex flex-col gap-3">
            <h2 id="me-log" className="text-xl font-bold text-text-strong">
              {t('me.log.title')}
            </h2>
            <div data-design-id="PG-ME-01-T2:t-log">
              <DataTable
                label={t('me.log.title')}
                columns={changeColumns}
                rows={items ? passkeyChanges(items) : undefined}
                rowKey={(row) => row.key}
                emptyText={t('me.log.empty')}
                stack
              />
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
