import { useEffect, useRef, useState } from 'react';
import { HttpError } from '../../../../shared/api/http-error';
import { t } from '../../../../shared/i18n/t';
import { Button } from '../../../../shared/ui/base/button';
import { DataTable, type Column } from '../../../../shared/ui/data-grid/data-table';
import { ErrorState } from '../../../../shared/ui/state/state-panel';
import { disconnectAgent, useAgentConnections } from '../api/connections';

type Connection = NonNullable<ReturnType<typeof useAgentConnections>['data']>['items'][number];

const STATES = ['유효', '만료됨', '철회됨'] as const;

const when = (value?: string) =>
  value
    ? new Date(value).toLocaleString('ko-KR', { dateStyle: 'medium', timeStyle: 'short' })
    : '—';

/** 연결하는 법 판의 묶음 — 글 열쇠의 앞부분과 줄 수. 도구 이름 · 수는 적지 않는다(도구 목록이 정본) */
const GUIDE = [
  ['agent.guide.connect', 5],
  ['agent.guide.tools', 6],
  ['agent.guide.order', 6],
] as const;

/** 연결하는 법 — 연결이 없으면 펼치고, 하나라도 있으면 접힌 한 줄로 둔다 */
function ConnectGuide({ open }: { open: boolean }) {
  return (
    <details
      open={open}
      className="min-w-0 self-start rounded-card border border-surface-border bg-surface-sunken p-3"
    >
      <summary className="cursor-pointer font-semibold text-text-strong">
        {t('agent.guide')}
      </summary>
      <div className="mt-2 flex flex-col gap-3">
        {GUIDE.map(([key, count]) => (
          <section key={key} className="flex flex-col gap-1">
            <h3 className="font-semibold text-text-strong">{t(key)}</h3>
            <ol className="list-decimal pl-5 text-md text-text-muted">
              {Array.from({ length: count }, (_, i) => (
                <li key={i}>{t(`${key}.${i + 1}` as Parameters<typeof t>[0])}</li>
              ))}
            </ol>
          </section>
        ))}
      </div>
    </details>
  );
}

/** 내 에이전트 연결 — 이 프로젝트의 연결 주소를 복사하고, 맺은 연결을 보고 끊는다 */
export function AgentConnectionsPanel({
  projectId,
  projectName,
}: {
  projectId: string;
  projectName: string;
}) {
  const connections = useAgentConnections(projectId);
  const [state, setState] = useState('');
  const [asking, setAsking] = useState<Connection | null>(null);
  const [requestKey, setRequestKey] = useState(() => crypto.randomUUID());
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const confirmBox = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(null);

  // 확인 상자가 열리면 초점을 옮겨 키보드 · 화면 낭독이 바로 읽게 한다
  useEffect(() => {
    if (asking) confirmBox.current?.focus();
  }, [asking]);

  if (connections.isError) {
    return (
      <ErrorState
        error={connections.error}
        onRetry={() => void connections.refetch()}
        retrying={connections.isFetching}
      />
    );
  }
  const data = connections.data;
  const rows = data?.items.filter((item) => !state || item.state === state);

  const copy = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setDone(t('agent.copied'));
    } catch {
      setDone(t('agent.copyFailed'));
    }
  };

  const disconnect = async (target: Connection) => {
    setBusy(true);
    setFailure(null);
    setDone(null);
    try {
      await disconnectAgent(projectId, target.id, requestKey);
      setRequestKey(crypto.randomUUID());
      setAsking(null);
      setDone(t('agent.disconnected'));
      await connections.refetch();
    } catch (error) {
      setFailure(
        error instanceof HttpError && error.detail ? error.detail : t('agent.disconnectFailed'),
      );
    } finally {
      setBusy(false);
    }
  };

  const columns: Column<Connection>[] = [
    {
      key: 'name',
      header: t('agent.col.name'),
      cell: (row) => (
        <>
          <span className="font-semibold text-text-strong">{row.name}</span>
          <span className="block text-sm text-text-muted">{row.client_name}</span>
        </>
      ),
    },
    {
      key: 'scope',
      header: t('agent.col.scope'),
      cell: (row) => (row.scope_write ? t('agent.scope.write') : t('agent.scope.read')),
    },
    { key: 'at', header: t('agent.col.at'), cell: (row) => when(row.connected_at) },
    { key: 'state', header: t('agent.col.state'), cell: (row) => row.state },
    { key: 'off', header: t('agent.col.off'), cell: (row) => when(row.revoked_at) },
    {
      key: 'act',
      header: t('agent.col.act'),
      cell: (row) =>
        row.state === '철회됨' ? null : (
          <Button
            aria-label={t('agent.disconnectOf', { name: row.name })}
            onClick={(event) => {
              opener.current = event.currentTarget;
              setFailure(null);
              setDone(null);
              setAsking(row);
            }}
          >
            {t('agent.disconnect')}
          </Button>
        ),
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      <section
        aria-label={t('agent.address')}
        data-design-id="PG-SET-01-T3:d-new"
        className="grid gap-4 rounded-card border border-surface-border bg-surface-raised p-4 desktop:grid-cols-2"
      >
        <div className="flex min-w-0 flex-col gap-2">
          <h2 className="font-semibold text-text-strong">{t('agent.address')}</h2>
          {data?.mcp_url ? (
            <div className="flex flex-wrap items-center gap-2">
              <code className="min-w-0 break-all">{data.mcp_url}</code>
              <Button data-design-id="PG-SET-01-T3:b-copy" onClick={() => void copy(data.mcp_url!)}>
                {t('agent.copy')}
              </Button>
            </div>
          ) : data ? (
            <p>{t('agent.closed')}</p>
          ) : null}
          <p className="text-md text-text-muted">{t('agent.how')}</p>
          <p data-design-id="PG-SET-01-T3:d-stop" className="text-md text-text-muted">
            {t('agent.stop')}
          </p>
        </div>
        {data ? <ConnectGuide open={data.items.length === 0} /> : null}
      </section>
      {done ? (
        <p role="status" className="text-tone-success-fg">
          {done}
        </p>
      ) : null}
      <label className="flex items-center gap-2 self-start" data-design-id="PG-SET-01-T3:q">
        <span>{t('agent.col.state')}</span>
        <select
          className="rounded-md border border-surface-border bg-surface-raised px-2 py-1"
          value={state}
          onChange={(event) => setState(event.target.value)}
        >
          <option value="">{t('agent.state.all')}</option>
          {STATES.map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </select>
      </label>
      {asking ? (
        <div
          ref={confirmBox}
          tabIndex={-1}
          role="alertdialog"
          aria-label={t('agent.disconnectOf', { name: asking.name })}
          data-design-id="PG-SET-01-T3:d-confirm"
          className="flex flex-col gap-2 rounded-card border border-surface-border bg-surface-raised p-4"
        >
          <p className="font-semibold text-text-strong">
            {t('agent.confirm', {
              name: asking.name,
              program: asking.client_name,
              project: projectName,
            })}
          </p>
          <p>{t('agent.confirm.body')}</p>
          {failure ? (
            <p role="alert" className="text-tone-danger-fg">
              {failure}
            </p>
          ) : null}
          <div className="flex gap-2">
            <Button
              variant="primary"
              busy={busy}
              busyLabel={t('agent.disconnecting')}
              onClick={() => void disconnect(asking)}
            >
              {t('agent.disconnect')}
            </Button>
            <Button
              disabled={busy}
              onClick={() => {
                setAsking(null);
                opener.current?.focus();
              }}
            >
              {t('common.cancel')}
            </Button>
          </div>
        </div>
      ) : null}
      <div data-design-id="PG-SET-01-T3:t-conn">
        <DataTable
          label={t('agent.table')}
          columns={columns}
          rows={rows}
          rowKey={(row) => row.id}
          emptyText={state ? t('agent.emptyFiltered') : t('agent.empty')}
        />
      </div>
    </div>
  );
}
