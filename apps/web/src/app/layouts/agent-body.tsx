import { useEffect, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import { MEDIA, useMediaQuery } from '../../shared/hooks/use-media-query';
import { t, type MessageKey } from '../../shared/i18n/t';
import { cn } from '../../shared/lib/cn';
import { IconButton } from '../../shared/ui/base/button';
import { Icon } from '../../shared/ui/icon/icon';
import { identityCard, identityMark } from './identity-card';
import { useShellPanels } from '../../shared/ui/shell/panels';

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

type GroupId = 'chat' | 'flow' | 'mine' | 'role';

function Group({
  id,
  label,
  open,
  onToggle,
  children,
}: {
  id: GroupId;
  label: MessageKey;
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

/** 에이전트 패널의 안쪽 — 머리 카드 · 묶음 넷 · 바닥 안내. 연결된 에이전트가 없는 동안의 모습이다 */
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
  const group = (id: GroupId) => ({ id, open: opened.includes(id), onToggle: toggle });
  const base = '/projects/' + encodeURIComponent(projectId);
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
        <p data-design-id="PG-COM-22:title" className="text-lg font-bold">
          {t('shell.agent.none')}
        </p>
      </div>
      <Group label="shell.agent.chat" {...group('chat')}>
        <p>{t('shell.agent.chat.empty')}</p>
      </Group>
      <Group label="shell.agent.flow" {...group('flow')}>
        <p>{t('shell.agent.flow.empty')}</p>
        <p>{t('shell.agent.flow.outside')}</p>
      </Group>
      <Group label="shell.agent.mine" {...group('mine')}>
        {projectId ? (
          <>
            <p>{t('shell.agent.mine.where')}</p>
            <Link
              to={base + '/changes'}
              className="rounded-sm font-semibold text-text-link underline"
            >
              {t('nav.changes')}
            </Link>
            <Link
              to={base + '/decisions'}
              className="rounded-sm font-semibold text-text-link underline"
            >
              {t('nav.decisions')}
            </Link>
          </>
        ) : (
          <p>{t('shell.agent.mine.pickProject')}</p>
        )}
      </Group>
      <Group label="shell.agent.role" {...group('role')}>
        <p>{t('shell.agent.role.empty')}</p>
      </Group>
      <p
        data-design-id="PG-COM-22:d-raw"
        className="mt-auto flex items-start gap-2 border-t border-surface-border pt-3 text-sm leading-body text-text-subtle"
      >
        <Icon name="lock" size="sm" />
        <span>{t('shell.agent.raw')}</span>
      </p>
    </div>
  );
}

/**
 * 상단 바의 에이전트 패널 단추. 열어 둔 채 화면 틀이 바뀌어도(대시보드 ↔ 프로젝트) 넓은 화면에서는 다시 열린다 —
 * 좁은 화면에서는 본문을 덮으므로 저절로 열지 않는다.
 */
export function AgentPanelButton() {
  const panels = useShellPanels();
  const { open: openPanel, close } = panels;
  const slot = panels.slots.agent;
  const shown = !!slot?.open && !slot.collapsed;
  const desktop = useMediaQuery(MEDIA.desktop);
  const show = () => openPanel('agent', { title: t('shell.agent.title'), children: <AgentBody /> });

  useEffect(() => {
    if (desktop && read(OPEN_KEY) === '1')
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
