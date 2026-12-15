import { useMenuTodo } from '../../features/overview';
import { Sheet } from '../../shared/ui/shell/sheet';
import { NavLink, useParams } from 'react-router';
import { cn } from '../../shared/lib/cn';
import { t } from '../../shared/i18n/t';
import { Icon } from '../../shared/ui/icon/icon';
import { identityCard, identityMark } from './identity-card';
import type { MenuMode } from './menu-state';
import { ProjectCard } from './project-switcher';
import { fillPath, type NavItem, type NavTree } from './nav';

function MenuLink({
  item,
  rail,
  onNavigate,
  designId,
  todo,
}: {
  item: NavItem;
  rail: boolean;
  onNavigate: () => void;
  designId?: string;
  /** 손댈 것 수 — 0 · 모름이면 보이지 않는다 */
  todo?: number;
}) {
  const params = useParams();
  const label = t(item.label);
  const todoText = todo ? t('shell.nav.todo', { n: todo }) : null;
  return (
    <NavLink
      to={fillPath(item.to, params)}
      end={item.to === '/' || item.exact === true}
      onClick={onNavigate}
      title={todoText ? `${label} — ${todoText}` : label}
      data-design-id={designId}
      aria-label={rail ? (todoText ? `${label}, ${todoText}` : label) : undefined}
      className={({ isActive }) =>
        cn(
          // 지금 여기 표시는 바탕색만이 아니라 왼쪽 띠로도 알린다
          'flex h-8 items-center gap-2 rounded-row border-l-2 text-lg',
          rail ? 'justify-center' : 'px-2',
          isActive
            ? 'border-state-selected-border bg-state-selected font-bold text-text-strong'
            : 'border-transparent font-medium text-text-muted hover:bg-state-hover hover:text-text-strong',
        )
      }
    >
      <Icon name={item.icon} size="sm" />
      {rail ? null : <span className="truncate">{label}</span>}
      {!rail && todo ? (
        <span
          data-design-id="PG-COM-10:n-todo"
          className="ml-auto min-w-5 shrink-0 rounded-full bg-state-selected px-1 text-center text-sm font-bold text-text-strong"
        >
          <span aria-hidden="true">{todo}</span>
          <span className="sr-only">{todoText}</span>
        </span>
      ) : null}
    </NavLink>
  );
}

/**
 * 왼쪽 메뉴 — 펼침 · 아이콘 줄은 본문 옆에 놓이고(본문을 덮지 않는다),
 * 휴대폰에서만 본문 위에 서랍으로 열린다. 접고 펴는 단추는 상단 바의 메뉴 단추 하나다.
 */
export function SideMenu({
  tree,
  mode,
  onCloseDrawer,
  orgName,
}: {
  tree: NavTree;
  mode: MenuMode;
  /** 휴대폰 서랍 맨 위에 보이는 조직 이름 — 그 폭에서는 상단 바에 자리가 없다 */
  orgName?: string | null;
  onCloseDrawer: () => void;
}) {
  const drawer = mode === 'drawer';
  const rail = mode === 'rail';
  const { projectId = '' } = useParams();
  const todo = useMenuTodo(
    projectId,
    tree.menuDesignId === 'PG-COM-10:tr-menu' && mode !== 'hidden',
  );

  if (mode === 'hidden') {
    return null;
  }
  const onNavigate = drawer ? onCloseDrawer : () => {};
  const content = (
    <nav
      id="side-menu"
      tabIndex={-1}
      data-shell-region="menu"
      aria-label={t('shell.nav.label')}
      className={cn(
        'flex shrink-0 flex-col gap-1 overflow-y-auto border-r border-surface-border bg-frame-raised p-2',
        'shell-menu',
        rail && 'shell-menu-rail',
        drawer && 'shell-menu-in-drawer',
      )}
    >
      {drawer && orgName ? (
        <p className="px-2 py-1 font-mono text-lg font-bold break-words text-text-strong">
          {orgName}
        </p>
      ) : null}
      {tree.menuDesignId === 'PG-COM-10:tr-menu' && projectId ? (
        <ProjectCard rail={rail} inDrawer={drawer} onPick={onNavigate} />
      ) : orgName && !drawer ? (
        // 조직 메뉴의 맨 위 — 지금 있는 조직의 표지와 이름. 아이콘 줄에서는 표지만 남는다
        <div
          className={cn(
            'mb-2 flex min-w-0 shrink-0 items-center',
            rail
              ? 'justify-center'
              : cn('gap-3 rounded-card p-3 shadow-panel', identityCard('org')),
          )}
        >
          <span
            aria-hidden="true"
            className={cn(
              'grid shrink-0 place-items-center rounded-md font-mono font-bold',
              rail
                ? cn('size-8 text-sm', identityCard('org'))
                : cn('size-10 text-lg', identityMark('org')),
            )}
          >
            {[...orgName][0]}
          </span>
          {rail ? null : (
            <span className="min-w-0 flex-1">
              <b className="line-clamp-2 text-lg leading-body break-words">{orgName}</b>
              <span className="identity-card-sub block text-sm">{t('shell.org.kind')}</span>
            </span>
          )}
        </div>
      ) : null}
      <MenuLink
        item={tree.top}
        rail={rail}
        onNavigate={onNavigate}
        designId={
          tree.menuDesignId === 'PG-COM-10:tr-menu' && tree.top.id === 'PG-PRJ-01'
            ? 'PG-COM-10:l-top'
            : undefined
        }
      />
      {tree.groups.map((group) => (
        <section
          key={group.label}
          data-design-id={tree.menuDesignId}
          className="mt-3 flex flex-col gap-1"
        >
          {rail ? null : (
            <h2 className="px-2 text-xs font-bold text-text-subtle">{t(group.label)}</h2>
          )}
          {group.items.map((item) => (
            <MenuLink
              key={item.id}
              item={item}
              rail={rail}
              onNavigate={onNavigate}
              todo={todo[item.id as keyof typeof todo]}
            />
          ))}
        </section>
      ))}
      {tree.bottom ? (
        <div className="mt-auto" data-design-id="PG-COM-10:l-bottom">
          <MenuLink item={tree.bottom} rail={rail} onNavigate={onNavigate} />
        </div>
      ) : null}
    </nav>
  );
  return drawer ? (
    <Sheet
      visible
      modal
      overlay
      title={t('shell.nav.label')}
      onClose={onCloseDrawer}
      className="shell-menu-drawer"
    >
      {content}
    </Sheet>
  ) : (
    content
  );
}
