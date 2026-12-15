import { useEffect, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import type { NextWorkItem, WorkItem } from '../../shared/api/generated/types.gen';
import { MEDIA, useMediaQuery } from '../../shared/hooks/use-media-query';
import { t, type MessageKey } from '../../shared/i18n/t';
import { cn } from '../../shared/lib/cn';
import { formatDay, formatTime, formatWhen } from '../../shared/lib/when';
import { IconButton } from '../../shared/ui/base/button';
import { StatusBadge } from '../../shared/ui/base/status-badge';
import { DataTable } from '../../shared/ui/data-grid/data-table';
import { Icon } from '../../shared/ui/icon/icon';
import { ErrorState } from '../../shared/ui/state/state-panel';
import { identityCard, identityMark } from './identity-card';
import { useShellPanels } from '../../shared/ui/shell/panels';
import { PANEL_ROWS, useAgentTurns } from './agent-turns';

/** 열어 둔 패널과 펴 둔 묶음 — 이 기기의 화면 취향이다 */
const OPEN_KEY = 'mlaa.agent.open';
const GROUPS_KEY = 'mlaa.agent.groups';

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // 기억하지 못해도 이번 화면에서는 바뀐다
  }
}

/**
 * 처음 틀이 설 때 패널을 열어 둘까 — 넓은 화면(wide)은 처음 들어오면 열고(디자인 시스템 「기본 열림」),
 * 한 번 열고 닫은 기억이 있으면 그것을 따른다. 좁은 화면은 본문을 덮으므로 저절로 열지 않는다.
 */
export function shouldOpenAtStart(
  stored: string | null,
  screen: { desktop: boolean; wide: boolean },
): boolean {
  if (stored === null) return screen.wide;
  return stored === '1' && screen.desktop;
}

type GroupId = 'flow' | 'mine';

function Group({
  id,
  label,
  count,
  open,
  onToggle,
  children,
}: {
  id: GroupId;
  label: MessageKey;
  /** 묶음 머리에 붙는 수 — 0이거나 모르면 보이지 않는다 */
  count?: number;
  open: boolean;
  onToggle: (id: GroupId) => void;
  children: ReactNode;
}) {
  const bodyId = 'agent-group-' + id;
  return (
    <section className="flex flex-col gap-2">
      <h3>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={open ? bodyId : undefined}
          onClick={() => onToggle(id)}
          className="flex h-8 w-full items-center gap-2 rounded-row px-1 text-left text-md font-bold text-text-muted hover:bg-state-hover hover:text-text-strong"
        >
          <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-brand-primary" />
          <span>{t(label)}</span>
          {count ? (
            <>
              {' '}
              <span
                data-design-id={id === 'mine' ? 'PG-COM-22:n-mine' : undefined}
                className="rounded-full bg-surface-sunken px-1.5 text-sm text-text-strong"
              >
                {count}
              </span>
            </>
          ) : null}
          <span aria-hidden="true" className="h-px flex-1 bg-surface-border" />
          <Icon name={open ? 'chevronDown' : 'chevronRight'} size="sm" />
        </button>
      </h3>
      {open ? (
        <div id={bodyId} className="flex flex-col gap-2 px-1 text-md leading-body text-text-muted">
          {children}
        </div>
      ) : null}
    </section>
  );
}

/** 묶음 하나를 읽지 못했을 때 — 그 자리에 까닭과 [다시 시도] */
function GroupError({
  error,
  onRetry,
  retrying,
}: {
  error: unknown;
  onRetry: () => void;
  retrying: boolean;
}) {
  return (
    <ErrorState
      error={error}
      title={t('shell.agent.groupError')}
      onRetry={onRetry}
      retrying={retrying}
    />
  );
}

/** 앞 몇 건만 보였을 때 — 전체 수와 그 목록의 주인 화면 */
function More({ total, to, where }: { total: number | undefined; to: string; where: string }) {
  if (!total || total <= PANEL_ROWS) return null;
  return (
    <Link to={to} className="self-start rounded-sm text-sm text-text-link underline">
      {t('shell.agent.more', { n: total, where })}
    </Link>
  );
}

const linkClass = 'rounded-sm text-text-link underline';

/**
 * 머리 카드 — 연결이 없으면 무엇이 되는지와 세 단계 · 연결하는 법으로 가는 길, 있으면 연결 수와 마지막으로 허락한 때.
 * 마지막으로 부른 때는 연결 조회에 없어 보이지 않는다.
 */
function ConnectState({
  projectId,
  turns,
  base,
}: {
  projectId: string;
  turns: ReturnType<typeof useAgentTurns>;
  base: string;
}) {
  if (!projectId)
    return (
      <p data-design-id="PG-COM-22:title" className="font-semibold text-text-strong">
        {t('shell.agent.connect.pickProject')}
      </p>
    );
  const { connected, connections, canConnect, permissions } = turns;
  // 권한을 아직 모르면 기다린다 — 권한이 없으면 연결 조회를 부르지 않고 안내와 요청할 곳만
  if (!permissions.data) return null;
  if (!canConnect)
    return (
      <>
        <p data-design-id="PG-COM-22:title" className="leading-body text-text-strong">
          {t('shell.agent.connect.intro')}
        </p>
        <p className="text-sm text-text-muted">{t('shell.agent.connect.noPermission')}</p>
      </>
    );
  if (connections.isError && !connections.data)
    return (
      <GroupError
        error={connections.error}
        onRetry={() => void connections.refetch()}
        retrying={connections.isFetching}
      />
    );
  if (!connected) return null;
  if (connected.n > 0)
    return (
      <p data-design-id="PG-COM-22:title" className="font-semibold text-text-strong">
        {t('shell.agent.connected', { n: connected.n, time: formatWhen(connected.lastAt) })}
      </p>
    );
  return (
    <>
      <p data-design-id="PG-COM-22:title" className="leading-body text-text-strong">
        {t('shell.agent.connect.intro')}
      </p>
      <ol
        aria-label={t('shell.agent.connect.steps')}
        className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-text-muted"
      >
        {(['step1', 'step2', 'step3'] as const).map((step, index) => (
          <li key={step} className="flex items-center gap-2">
            {index > 0 ? <Icon name="chevronRight" size="sm" /> : null}
            <span>{t(`shell.agent.connect.${step}`)}</span>
          </li>
        ))}
      </ol>
      <Link to={base + '/settings?tab=agents'} className={cn(linkClass, 'self-start')}>
        {t('shell.agent.connect.howto')}
      </Link>
    </>
  );
}

/** 에이전트 패널의 안쪽 — 머리 카드 · 모드 상태 · 묶음 넷 · 바닥(기준 시각 · 원문 안내) */
function AgentBody() {
  const { projectId = '' } = useParams();
  const [opened, setOpened] = useState<readonly string[]>(
    () => read(GROUPS_KEY)?.split(',') ?? ['flow'],
  );
  const toggle = (id: GroupId) => {
    const next = opened.includes(id) ? opened.filter((item) => item !== id) : [...opened, id];
    write(GROUPS_KEY, next.join(','));
    setOpened(next);
  };
  const turns = useAgentTurns(projectId);
  // 접혀 있거나 닫혀 있던 패널이 다시 보이면 새로 읽는다 — 그 사이 에이전트가 쓴 것을 놓치지 않게
  const slot = useShellPanels().slots.agent;
  const shown = !!slot?.open && !slot.collapsed;
  const { refresh } = turns;
  const [wasShown, setWasShown] = useState(shown);
  useEffect(() => {
    if (shown && !wasShown) refresh();
    setWasShown(shown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown]);
  const group = (id: GroupId) => ({ id, open: opened.includes(id), onToggle: toggle });
  const base = '/projects/' + encodeURIComponent(projectId);
  const { ready, waiting, changes, form, questions, mode } = turns;
  return (
    <div className="flex min-h-full flex-col gap-3">
      <div className={cn('flex items-center gap-3 rounded-card p-3', identityCard('agent'))}>
        <span
          aria-hidden="true"
          className={cn(
            'grid size-10 shrink-0 place-items-center rounded-md',
            identityMark('agent'),
          )}
        >
          <Icon name="agent" />
        </span>
        <div className="flex min-w-0 flex-col gap-2">
          <ConnectState projectId={projectId} turns={turns} base={base} />
        </div>
      </div>
      {mode ? (
        <p
          data-design-id="PG-COM-22:h-mode"
          className="flex flex-wrap items-baseline gap-2 border-b border-surface-divider px-1 pb-3 text-md"
        >
          <span className="text-text-muted">{t('shell.agent.mode')}</span>
          <span className="font-semibold text-text-strong">
            {mode.kind === 'wait'
              ? t('shell.agent.mode.wait', { n: mode.n })
              : mode.kind === 'ready'
                ? t('shell.agent.mode.ready', { n: mode.n })
                : t('shell.agent.mode.off')}
          </span>
        </p>
      ) : null}
      {projectId ? (
        <Group label="shell.agent.flow" {...group('flow')}>
          <>
            <h4 className="font-semibold text-text-default">{t('shell.agent.ready')}</h4>
            <p className="text-sm">{t('shell.agent.ready.scope')}</p>
            {ready.isError && !ready.data ? (
              <GroupError
                error={ready.error}
                onRetry={() => void ready.refetch()}
                retrying={ready.isFetching}
              />
            ) : (
              <div data-design-id="PG-COM-22:f-ready">
                <DataTable<NextWorkItem>
                  label={t('shell.agent.ready')}
                  rows={ready.data?.items.slice(0, PANEL_ROWS)}
                  rowKey={(row) => row.id}
                  emptyText={t('shell.agent.ready.empty')}
                  columns={[
                    {
                      key: 'order',
                      header: t('shell.agent.ready.order'),
                      cell: (row) => (ready.data?.items.indexOf(row) ?? 0) + 1,
                    },
                    {
                      key: 'work',
                      header: t('shell.agent.ready.work'),
                      cell: (row) => (
                        <Link
                          to={base + '/work/' + encodeURIComponent(row.id)}
                          className={linkClass}
                        >
                          {row.name}
                        </Link>
                      ),
                    },
                    {
                      key: 'moscow',
                      header: t('shell.agent.ready.moscow'),
                      cell: (row) =>
                        row.moscow ? (
                          <StatusBadge tone={row.moscow === '필수' ? 'progress' : 'neutral'}>
                            {row.moscow}
                          </StatusBadge>
                        ) : null,
                    },
                  ]}
                />
              </div>
            )}
            <More total={ready.data?.total} to={base + '/work'} where={t('nav.work')} />
            <h4 className="font-semibold text-text-default">{t('shell.agent.wait')}</h4>
            {waiting.isError && !waiting.data ? (
              <GroupError
                error={waiting.error}
                onRetry={() => void waiting.refetch()}
                retrying={waiting.isFetching}
              />
            ) : (
              <div data-design-id="PG-COM-22:f-wait">
                <DataTable<WorkItem>
                  label={t('shell.agent.wait')}
                  rows={waiting.data?.items.slice(0, PANEL_ROWS)}
                  rowKey={(row) => row.id}
                  emptyText={t('shell.agent.wait.empty')}
                  columns={[
                    {
                      key: 'work',
                      header: t('shell.agent.wait.work'),
                      cell: (row) => (
                        <Link
                          to={base + '/work/' + encodeURIComponent(row.id)}
                          className={linkClass}
                        >
                          {[row.wbs_no, row.title ?? row.no].filter(Boolean).join(' ')}
                        </Link>
                      ),
                    },
                    {
                      key: 'what',
                      header: t('shell.agent.wait.what'),
                      cell: () => (
                        <Link to={base + '/decision-requests'} className={linkClass}>
                          {t('shell.agent.wait.open')}
                        </Link>
                      ),
                    },
                  ]}
                />
              </div>
            )}
            <More total={waiting.data?.total} to={base + '/work'} where={t('nav.work')} />
          </>
        </Group>
      ) : null}
      <Group label="shell.agent.mine" count={turns.mine} {...group('mine')}>
        {projectId ? (
          <>
            {turns.canApprove ? (
              <>
                <h4 className="font-semibold text-text-default">{t('shell.agent.cr')}</h4>
                {changes.isError && !changes.data ? (
                  <GroupError
                    error={changes.error}
                    onRetry={() => void changes.refetch()}
                    retrying={changes.isFetching}
                  />
                ) : (
                  <div data-design-id="PG-COM-22:t-cr">
                    <DataTable
                      label={t('shell.agent.cr')}
                      rows={changes.data?.items?.slice(0, PANEL_ROWS)}
                      rowKey={(row) => row.id ?? ''}
                      emptyText={t('shell.agent.cr.empty')}
                      columns={[
                        {
                          key: 'request',
                          header: t('shell.agent.cr.request'),
                          cell: (row) => (
                            <Link
                              to={base + '/changes/' + encodeURIComponent(row.id ?? '')}
                              className={linkClass}
                            >
                              {row.reason || t('shell.agent.cr.noReason')}
                            </Link>
                          ),
                        },
                        {
                          key: 'at',
                          header: t('shell.agent.cr.at'),
                          cell: (row) => formatDay(row.at),
                          className: 'whitespace-nowrap',
                        },
                      ]}
                    />
                  </div>
                )}
                <More total={changes.data?.total} to={base + '/changes'} where={t('nav.changes')} />
              </>
            ) : null}
            <h4 className="font-semibold text-text-default">{t('shell.agent.dq')}</h4>
            {form.isError && !form.data ? (
              <GroupError
                error={form.error}
                onRetry={() => void form.refetch()}
                retrying={form.isFetching}
              />
            ) : (
              <div data-design-id="PG-COM-22:t-dq">
                <DataTable
                  label={t('shell.agent.dq')}
                  rows={questions?.slice(0, PANEL_ROWS)}
                  rowKey={(row) => row.id}
                  emptyText={t('shell.agent.dq.empty')}
                  columns={[
                    {
                      key: 'question',
                      header: t('shell.agent.dq.question'),
                      cell: (row) => (
                        <Link to={base + '/decision-requests'} className={linkClass}>
                          {row.question}
                        </Link>
                      ),
                    },
                    {
                      key: 'reco',
                      header: t('shell.agent.dq.reco'),
                      cell: (row) =>
                        row.options.find((option) => option.line_id === row.reco)?.name ??
                        t('shell.agent.dq.noReco'),
                    },
                  ]}
                />
              </div>
            )}
            <More
              total={questions?.length}
              to={base + '/decision-requests'}
              where={t('shell.agent.dq.where')}
            />
          </>
        ) : (
          <p>{t('shell.agent.mine.pickProject')}</p>
        )}
      </Group>
      <div className="mt-auto flex flex-col gap-1 border-t border-surface-border pt-3 text-sm leading-body text-text-subtle">
        {turns.updatedAt > 0 ? (
          <p data-design-id="PG-COM-22:asof">
            {t('shell.agent.asof', { time: formatTime(new Date(turns.updatedAt).toISOString()) })}
          </p>
        ) : null}
        <p data-design-id="PG-COM-22:d-raw" className="flex items-start gap-2">
          <Icon name="lock" size="sm" />
          <span>{t('shell.agent.raw')}</span>
        </p>
      </div>
    </div>
  );
}

/**
 * 상단 바의 에이전트 패널 단추. 넓은 화면(wide)은 처음 들어오면 열어 두고, 열어 둔 채 화면 틀이 바뀌어도
 * (대시보드 ↔ 프로젝트) 데스크톱 폭에서는 다시 열린다 — 좁은 화면에서는 본문을 덮으므로 저절로 열지 않는다.
 */
export function AgentPanelButton() {
  const panels = useShellPanels();
  const { open: openPanel, close } = panels;
  const slot = panels.slots.agent;
  const shown = !!slot?.open && !slot.collapsed;
  const desktop = useMediaQuery(MEDIA.desktop);
  const wide = useMediaQuery(MEDIA.wide);
  const show = () => openPanel('agent', { title: t('shell.agent.title'), children: <AgentBody /> });

  useEffect(() => {
    if (shouldOpenAtStart(read(OPEN_KEY), { desktop, wide }))
      openPanel('agent', { title: t('shell.agent.title'), children: <AgentBody /> });
    // 틀이 처음 설 때 한 번만 되살린다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (slot) write(OPEN_KEY, slot.open ? '1' : '0');
  }, [slot]);

  return (
    <IconButton
      label={t('shell.agent.button')}
      data-design-id="PG-COM-01:b-agent"
      aria-expanded={shown}
      onClick={() => (shown ? close('agent') : show())}
      className={shown ? 'bg-state-selected text-text-strong' : undefined}
    >
      <Icon name="agent" />
    </IconButton>
  );
}
