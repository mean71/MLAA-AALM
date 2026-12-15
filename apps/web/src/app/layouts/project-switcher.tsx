import { useQuery } from '@tanstack/react-query';
import { useDeferredValue, useId, useState, type CSSProperties } from 'react';
import { Link, useParams } from 'react-router';
import { getProjectsProjectIdOptions } from '../../shared/api/generated/@tanstack/react-query.gen';
import { useQ } from '../../shared/api/queries.generated';
import { t } from '../../shared/i18n/t';
import { cn } from '../../shared/lib/cn';
import { Skeleton } from '../../shared/ui/base/skeleton';
import { Icon } from '../../shared/ui/icon/icon';
import { identityCard, identityMark } from './identity-card';
import { usePopover } from './use-popover';

/** 작은 창에 한 번에 싣는 프로젝트 수 — 넘으면 이름으로 좁힌다 */
const SIZE = 50;

/** 지금 연 프로젝트 — 프로젝트 밖이면 묻지 않는다 */
function useCurrentProject() {
  const { projectId = '' } = useParams();
  const project = useQuery({
    ...getProjectsProjectIdOptions({ path: { project_id: projectId } }),
    retry: false,
    enabled: projectId !== '',
  });
  return { projectId, project };
}

/** 이름에서 만든 글자 표지 */
function mark(name: string): string {
  return [...name].slice(0, 2).join('').toUpperCase();
}

/** 프로젝트 바꾸기의 안쪽 — 이름으로 찾고 고르면 그 프로젝트가 열린다 */
function ProjectList({ current, onPick }: { current: string; onPick: () => void }) {
  const [keyword, setKeyword] = useState('');
  const q = useDeferredValue(keyword.trim());
  const projects = useQ('Q-0019-08', { query: { q: q || undefined, page: 1, size: SIZE } });
  const items = projects.data?.items;
  const more = (projects.data?.total ?? 0) - (items?.length ?? 0);
  return (
    <>
      <input
        type="search"
        data-design-id="PG-COM-02:f-q"
        aria-label={t('shell.project.search')}
        placeholder={t('shell.project.search')}
        value={keyword}
        onChange={(event) => setKeyword(event.target.value)}
        autoFocus
        className="h-8 w-full rounded-md border border-surface-border-strong bg-surface-raised px-2 text-lg text-text-strong"
      />
      <div className="min-h-0 overflow-y-auto" data-design-id="PG-COM-02:t-prj">
        {projects.isError && !items ? (
          <div role="alert" className="flex flex-col items-start gap-2 p-2 text-md">
            <span>{t('shell.project.error')}</span>
            <button
              type="button"
              onClick={() => void projects.refetch()}
              className="rounded-sm font-semibold text-text-link underline"
            >
              {t('common.retry')}
            </button>
          </div>
        ) : !items ? (
          <div role="status" aria-label={t('common.loading')} className="flex flex-col gap-2 p-2">
            <Skeleton className="h-5 w-full" />
            <Skeleton className="h-5 w-2/3" />
          </div>
        ) : items.length === 0 ? (
          <p className="p-2 text-md leading-body text-text-muted">
            {t(q ? 'shell.project.noMatch' : 'shell.project.empty')}
          </p>
        ) : (
          <ul className="flex flex-col gap-1">
            {items.map((item) => (
              <li key={item.id}>
                <Link
                  to={`/projects/${encodeURIComponent(item.id ?? '')}`}
                  aria-current={item.id === current ? 'true' : undefined}
                  onClick={onPick}
                  className={cn(
                    'flex items-center gap-2 rounded-row px-2 py-1 text-lg hover:bg-state-hover',
                    item.id === current
                      ? 'bg-state-selected font-bold text-text-strong'
                      : 'text-text-default',
                  )}
                >
                  <span className="min-w-0 flex-1 break-words">{item.name}</span>
                  {item.archived ? (
                    <span className="shrink-0 text-xs text-text-subtle">
                      {t('settings.state.archived')}
                    </span>
                  ) : null}
                  {item.id === current ? <Icon name="check" size="sm" /> : null}
                </Link>
              </li>
            ))}
          </ul>
        )}
        {more > 0 ? (
          <p className="p-2 text-sm text-text-subtle">
            {t('shell.project.more', { n: String(more) })}
          </p>
        ) : null}
      </div>
      <Link
        to="/"
        data-design-id="PG-COM-02:l-all"
        onClick={onPick}
        className="rounded-row px-2 py-1 text-md font-semibold text-text-link hover:bg-state-hover"
      >
        {t('shell.project.all')}
      </Link>
    </>
  );
}

/**
 * 프로젝트 바꾸기 작은 창을 여는 단추. 창은 화면 좌표에 놓는다 —
 * 왼쪽 메뉴처럼 스스로 구르는 칸 안에서 열어도 잘리지 않는다.
 */
function Switcher({
  current,
  className,
  buttonClassName,
  designId,
  label,
  onPick,
  priority,
  children,
}: {
  current: string;
  className?: string;
  buttonClassName: string;
  designId: string;
  label: string;
  onPick?: () => void;
  priority?: number;
  children: React.ReactNode;
}) {
  const { open, setOpen, close, rootRef } = usePopover(priority);
  const [place, setPlace] = useState<CSSProperties>({});
  const panelId = useId();
  const toggle = () => {
    const rect = rootRef.current?.getBoundingClientRect();
    if (rect) {
      const left = Math.max(8, Math.min(rect.left, window.innerWidth - 8 - 288));
      setPlace({ left, top: rect.bottom + 4, maxHeight: window.innerHeight - rect.bottom - 16 });
    }
    setOpen((before) => !before);
  };
  return (
    <div ref={rootRef} className={className}>
      <button
        type="button"
        data-design-id={designId}
        aria-label={label}
        title={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={toggle}
        className={buttonClassName}
      >
        {children}
      </button>
      {open ? (
        <div
          id={panelId}
          role="dialog"
          aria-label={t('shell.project.switch')}
          style={place}
          className="fixed z-dropdown flex w-72 max-w-[calc(100vw-1rem)] flex-col gap-2 rounded-card border border-surface-border bg-surface-popover p-2 text-left shadow-panel"
        >
          <ProjectList
            current={current}
            onPick={() => {
              close();
              onPick?.();
            }}
          />
        </div>
      ) : null}
    </div>
  );
}

/** 상단 바의 [프로젝트 바꾸기] — 지금 연 프로젝트의 이름, 프로젝트 밖이면 「프로젝트 고르기」 */
export function ProjectSwitchButton() {
  const { projectId, project } = useCurrentProject();
  const name = project.data?.name;
  const text = projectId ? (name ?? null) : t('shell.project.pick');
  return (
    <Switcher
      current={projectId}
      className="min-w-0"
      designId="PG-COM-01:b-prj"
      label={name ? t('shell.project.switchFrom', { name }) : t('shell.project.switch')}
      buttonClassName="flex h-8 max-w-48 min-w-0 items-center gap-2 rounded-md border border-surface-border-strong bg-surface-raised px-2 text-md font-bold text-text-strong hover:bg-state-hover"
    >
      {projectId ? (
        <span aria-hidden="true" className="size-2 shrink-0 rounded-sm bg-brand-primary" />
      ) : null}
      {text === null ? (
        <Skeleton className="h-4 w-20" />
      ) : (
        <span className="min-w-0 truncate">{text}</span>
      )}
      <Icon name="chevronDown" size="sm" />
    </Switcher>
  );
}

/**
 * 왼쪽 메뉴 맨 위의 프로젝트 정체성 카드 — 지금 연 프로젝트의 표지와 이름. 누르면 다른 프로젝트로 바꾼다.
 * 아이콘 줄에서는 표지만 남는다.
 */
export function ProjectCard({
  rail,
  inDrawer,
  onPick,
}: {
  rail: boolean;
  inDrawer: boolean;
  onPick: () => void;
}) {
  const { projectId, project } = useCurrentProject();
  if (!projectId) return null;
  const name = project.data?.name;
  const emblem = (
    <span
      aria-hidden="true"
      className={cn(
        'grid shrink-0 place-items-center rounded-md font-mono font-bold',
        rail
          ? cn('size-8 text-sm', identityCard('project'))
          : cn('size-10 text-lg', identityMark('project')),
      )}
    >
      {name ? mark(name) : '·'}
    </span>
  );
  return (
    <Switcher
      current={projectId}
      className="mb-2 shrink-0"
      designId="PG-COM-10:b-here"
      label={name ? t('shell.project.switchFrom', { name }) : t('shell.project.switch')}
      onPick={onPick}
      // 휴대폰 서랍 안에서는 서랍보다 먼저 Esc를 받는다
      priority={inDrawer ? 45 : 20}
      buttonClassName={cn(
        'flex w-full min-w-0 items-center text-left',
        rail
          ? 'justify-center rounded-md hover:bg-state-hover'
          : cn('gap-3 rounded-card p-3 shadow-panel', identityCard('project')),
      )}
    >
      {emblem}
      {rail ? null : (
        <>
          <span className="min-w-0 flex-1">
            {name ? (
              <b className="line-clamp-2 text-lg leading-body break-words">{name}</b>
            ) : project.isError ? (
              <b className="block text-lg">{t('shell.project.pick')}</b>
            ) : (
              <Skeleton className="h-5 w-24" />
            )}
            <span className="identity-card-sub block text-sm">
              {t(project.data?.archived ? 'shell.project.archived' : 'shell.project.kind')}
            </span>
          </span>
          <Icon name="chevronDown" size="sm" />
        </>
      )}
    </Switcher>
  );
}
