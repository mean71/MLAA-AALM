import { Link, useMatches } from 'react-router';
import { t } from '../../shared/i18n/t';
import { useTheme } from '../../shared/theme/use-theme';
import { toggledAppearance } from '../../shared/theme/theme-resolver';
import { Avatar } from '../../shared/ui/base/avatar';
import { IconButton } from '../../shared/ui/base/button';
import { Skeleton } from '../../shared/ui/base/skeleton';
import { Icon } from '../../shared/ui/icon/icon';
import { crumbs } from './nav';

export interface TopBarProps {
  /** 왼쪽 메뉴가 펴져 있는가 — 메뉴 단추의 이름이 따라 바뀐다 */
  menuOpen: boolean;
  onToggleMenu: () => void;
  /** 지금 쓰는 계정의 이름 — 아직 읽는 중이면 null */
  accountName: string | null;
}

/** 지금 위치 — 앞 단을 누르면 그리로 간다 */
function Breadcrumb() {
  const trail = crumbs(useMatches());
  if (trail.length === 0) {
    return null;
  }
  return (
    <nav aria-label={t('shell.breadcrumb.label')} className="hidden min-w-0 tablet:block">
      <ol className="flex min-w-0 items-center gap-1 text-md whitespace-nowrap">
        {trail.map((crumb, index) => {
          const last = index === trail.length - 1;
          return (
            <li key={crumb.id} className="flex min-w-0 items-center gap-1">
              {index > 0 ? (
                <span className="text-text-subtle">
                  <Icon name="chevronRight" size="sm" />
                </span>
              ) : null}
              {last ? (
                <span aria-current="page" className="truncate px-1 font-bold text-text-strong">
                  {t(crumb.label)}
                </span>
              ) : (
                <Link
                  to={crumb.to}
                  className="truncate rounded-sm px-1 text-text-muted hover:bg-state-hover hover:text-text-strong"
                >
                  {t(crumb.label)}
                </Link>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/** 상단 바 — 왼쪽은 조직과 지금 있는 곳, 오른쪽은 프로필 */
export function TopBar({ menuOpen, onToggleMenu, accountName }: TopBarProps) {
  const { applied, setAppearance } = useTheme();
  const appName = t('app.name');
  return (
    <header className="relative z-sticky flex h-12 shrink-0 items-center gap-2 bg-frame-bg px-3 shadow-topbar">
      <IconButton
        label={t(menuOpen ? 'shell.menu.collapse' : 'shell.menu.expand')}
        aria-expanded={menuOpen}
        aria-controls="side-menu"
        onClick={onToggleMenu}
      >
        <Icon name="menu" />
      </IconButton>
      <Link
        to="/"
        title={t('shell.org.home', { org: appName })}
        className="hidden items-center gap-2 rounded-md px-1 font-mono text-xl font-bold text-text-strong tablet:flex"
      >
        <span
          aria-hidden="true"
          className="grid size-6 place-items-center rounded-md bg-brand-primary text-md text-brand-on-primary"
        >
          {appName[0]}
        </span>
        <span>{appName}</span>
      </Link>
      <Breadcrumb />
      <div className="ml-auto flex items-center gap-1">
        <IconButton
          label={t(applied === 'dark' ? 'shell.theme.toLight' : 'shell.theme.toDark')}
          onClick={() => setAppearance(toggledAppearance(applied))}
        >
          <Icon name={applied === 'dark' ? 'sun' : 'moon'} />
        </IconButton>
        <div className="flex items-center gap-2 pl-2" aria-label={t('shell.account.label')}>
          {accountName === null ? (
            <Skeleton className="h-4 w-24" />
          ) : (
            <>
              <Avatar name={accountName} />
              <span className="hidden text-md font-bold text-text-strong desktop:inline">
                {accountName}
              </span>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
