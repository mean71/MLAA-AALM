import { Link, useMatches } from 'react-router';
import { isServiceAdmin, type Me } from '../../features/foundation/auth';
import { t } from '../../shared/i18n/t';
import { useTheme } from '../../shared/theme/use-theme';
import { toggledAppearance } from '../../shared/theme/theme-resolver';
import { IconButton } from '../../shared/ui/base/button';
import { Icon } from '../../shared/ui/icon/icon';
import { AccountMenu } from './account-menu';
import { AgentPanelButton } from './agent-body';
import { CreateMenu } from './create-menu';
import { HelpMenu } from './help-menu';
import { crumbs } from './nav';
import { ProjectSwitchButton } from './project-switcher';

export interface TopBarProps {
  /** 왼쪽 메뉴가 펴져 있는가 — 메뉴 단추의 이름이 따라 바뀐다 */
  menuOpen: boolean;
  onToggleMenu: () => void;
  /** 지금 쓰는 계정 — 아직 읽는 중이거나 읽지 못했으면 null */
  me: Me | null;
}

/** 지금 위치 — 앞 단을 누르면 그리로 간다 */
function Breadcrumb() {
  const trail = crumbs(useMatches());
  if (trail.length === 0) {
    return null;
  }
  return (
    <nav
      data-design-id="PG-COM-01:d-bc"
      aria-label={t('shell.breadcrumb.label')}
      className="hidden min-w-0 tablet:block"
    >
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
export function TopBar({ menuOpen, onToggleMenu, me }: TopBarProps) {
  const { applied, setAppearance } = useTheme();
  // 왼쪽 위는 조직의 정체성이다 — 조직 이름과 이름에서 만든 글자 표지. 아직 모르면 서비스 이름
  const appName = me?.org_name ?? t('app.name');
  // 서비스 관리자 계정의 화면에는 조직의 프로젝트와 에이전트가 나오지 않는다
  const member = me !== null && !isServiceAdmin(me);
  return (
    <header
      tabIndex={-1}
      data-shell-region="topbar"
      className="shell-topbar relative z-sticky flex shrink-0 items-center gap-2 bg-frame-bg px-3 shadow-topbar"
    >
      <IconButton
        label={t(menuOpen ? 'shell.menu.collapse' : 'shell.menu.expand')}
        aria-expanded={menuOpen}
        aria-controls="side-menu"
        data-design-id="PG-COM-01:b-menu"
        onClick={onToggleMenu}
      >
        <Icon name="menu" />
      </IconButton>
      <Link
        to="/"
        data-design-id="PG-COM-01:l-org"
        title={t('shell.org.home', { org: appName })}
        className="hidden min-w-0 items-center gap-2 rounded-md px-1 font-mono text-xl font-bold text-text-strong tablet:flex"
      >
        <span
          aria-hidden="true"
          className="grid size-6 place-items-center rounded-md bg-brand-primary text-md text-brand-on-primary"
        >
          {[...appName][0]}
        </span>
        <span className="break-words">{appName}</span>
      </Link>
      {member ? <ProjectSwitchButton /> : null}
      <Breadcrumb />
      <div className="ml-auto flex shrink-0 items-center gap-1">
        {member ? <CreateMenu /> : null}
        {member ? <AgentPanelButton /> : null}
        <IconButton
          label={t(applied === 'dark' ? 'shell.theme.toLight' : 'shell.theme.toDark')}
          data-design-id="PG-COM-01:b-theme"
          onClick={() => setAppearance(toggledAppearance(applied))}
        >
          <Icon name={applied === 'dark' ? 'sun' : 'moon'} />
        </IconButton>
        <HelpMenu />
        <AccountMenu me={me} />
      </div>
    </header>
  );
}
