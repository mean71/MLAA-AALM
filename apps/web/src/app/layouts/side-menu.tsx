import { Sheet } from '../../shared/ui/shell/sheet';
import { NavLink, useParams } from 'react-router';
import { cn } from '../../shared/lib/cn';
import { t } from '../../shared/i18n/t';
import { Icon } from '../../shared/ui/icon/icon';
import type { MenuMode } from './menu-state';
import { ProjectCard } from './project-switcher';
import { fillPath, type NavItem, type NavTree } from './nav';

function MenuLink({
  item,
  rail,
  onNavigate,
}: {
  item: NavItem;
  rail: boolean;
  onNavigate: () => void;
}) {
  const params = useParams();
  const label = t(item.label);
  return (
    <NavLink
      to={fillPath(item.to, params)}
      end={item.to === '/' || item.exact === true}
      onClick={onNavigate}
      title={rail ? label : undefined}
      aria-label={rail ? label : undefined}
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
      {tree.menuDesignId === 'PG-COM-10:tr-menu' ? (
        <ProjectCard rail={rail} inDrawer={drawer} onPick={onNavigate} />
      ) : null}
      <MenuLink item={tree.top} rail={rail} onNavigate={onNavigate} />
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
            <MenuLink key={item.id} item={item} rail={rail} onNavigate={onNavigate} />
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
