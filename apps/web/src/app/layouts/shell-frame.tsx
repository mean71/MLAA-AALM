import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { ShellPanelsProvider, useShellPanels } from '../../shared/ui/shell/panels';
import { SidePanel } from '../../shared/ui/shell/side-panel';
import { AgentPanel } from '../../shared/ui/shell/agent-panel';
import { shellLayout, menuWidthRange } from './shell-layout';
import { MenuResizer } from './menu-resizer';
import { Navigate, Outlet, useLocation, useMatches } from 'react-router';
import { useSession } from '../../features/foundation/auth';
import { t } from '../../shared/i18n/t';
import { Skeleton } from '../../shared/ui/base/skeleton';
import { ErrorState } from '../../shared/ui/state/state-panel';
import { LandingPage } from '../../features/foundation/public';
import { decideRoute, isLandingPath, loginPath, routeAccess } from '../router/guard';
import { PublicFrame } from './public-layout';
import { useMenuState } from './menu-state';
import type { NavTree } from './nav';
import { SideMenu } from './side-menu';
import { TopBar } from './top-bar';

/**
 * 로그인 뒤의 틀 — 상단 바 + 왼쪽 메뉴 + 본문.
 * 화면이 바뀌어도 틀은 다시 그리지 않고 본문만 바뀐다.
 */
export function ShellFrame({ nav }: { nav: NavTree }) {
  return (
    <ShellPanelsProvider>
      <Frame nav={nav} />
    </ShellPanelsProvider>
  );
}
function Frame({ nav }: { nav: NavTree }) {
  const session = useSession();
  const location = useLocation();
  const menu = useMenuState();
  const decision = decideRoute(routeAccess(useMatches(), 'signed-in'), session.status);

  const panels = useShellPanels();
  const [resizing, setResizing] = useState(false);
  const frame = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(() => (typeof window === 'undefined' ? 0 : window.innerWidth));
  useEffect(() => {
    const el = frame.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => setWidth(el.clientWidth));
    observer.observe(el);
    setWidth(el.clientWidth);
    return () => observer.disconnect();
  }, []);
  const side = panels.slots.side;
  const agent = panels.slots.agent;
  const layout = shellLayout({
    width,
    menu: menu.mode,
    side: !!side?.open,
    wide: side?.request.wide,
    agent: !!agent?.open,
    collapsed: agent?.collapsed,
    agentWidth: panels.agentWidth,
    menuWidth: menu.width ?? undefined,
  });
  const overlays = panels.order
    .filter((kind) => layout[kind].mode === 'overlay' || layout[kind].mode === 'sheet')
    .filter((kind) => !panels.slots[kind]?.collapsed);
  const active = overlays.at(-1);
  const closePanel = panels.close;
  const closeSide = useCallback(() => closePanel('side'), [closePanel]);
  const sideActive = layout.side.mode === 'docked' || active === 'side';
  const agentActive = layout.agent.mode === 'docked' || active === 'agent';
  if (decision === 'to-login') {
    // 로그인하지 않고 첫 주소로 왔으면 주소를 바꾸지 않고 메인 페이지를 그린다
    if (isLandingPath(location)) {
      return (
        <PublicFrame overlay>
          <LandingPage />
        </PublicFrame>
      );
    }
    return <Navigate to={loginPath(location)} replace />;
  }
  const menuOpen = menu.mode === 'open' || menu.mode === 'drawer';
  return (
    <div
      ref={frame}
      className={resizing ? 'app-shell bg-frame-bg shell-resizing' : 'app-shell bg-frame-bg'}
      style={
        {
          '--shell-menu': layout.nav + 'px',
          '--shell-side': (layout.side.mode === 'docked' ? layout.side.width : 0) + 'px',
          '--shell-agent': (layout.agent.mode === 'docked' ? layout.agent.width : 0) + 'px',
        } as CSSProperties
      }
      onKeyDown={(event) => {
        if (event.key !== 'F6') return;
        event.preventDefault();
        const modal = frame.current?.querySelector<HTMLElement>('dialog[aria-modal="true"][open]');
        if (modal) {
          modal.querySelector<HTMLElement>('input,button,[tabindex]')?.focus();
          return;
        }
        const regions = Array.from(
          frame.current?.querySelectorAll<HTMLElement>('[data-shell-region]') ?? [],
        ).filter((el) => el.getClientRects().length > 0);
        const current = regions.findIndex(
          (el) => el === document.activeElement || el.contains(document.activeElement),
        );
        regions[(current + (event.shiftKey ? -1 : 1) + regions.length) % regions.length]?.focus();
      }}
    >
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:z-toast focus:bg-surface-raised focus:p-2"
      >
        {t('shell.skip')}
      </a>
      <TopBar menuOpen={menuOpen} onToggleMenu={menu.toggle} me={session.me} />
      <div className="shell-row">
        {decision === 'render' && (menu.mode === 'open' || menu.mode === 'rail') ? (
          <MenuResizer
            folded={menu.mode === 'rail'}
            current={layout.nav}
            range={menuWidthRange(width)}
            menu={menu}
            onDragging={setResizing}
          />
        ) : null}
        {decision === 'render' ? (
          <SideMenu
            tree={nav}
            mode={menu.mode}
            onCloseDrawer={menu.closeDrawer}
            orgName={session.me?.org_name}
          />
        ) : null}
        <main id="main" data-shell-region="main" tabIndex={-1} className="shell-main bg-surface-bg">
          <div className="shell-content p-4">
            {decision === 'wait' ? (
              <div role="status" aria-label={t('common.loading')} className="flex flex-col gap-3">
                <Skeleton className="h-6 w-48" />
                <Skeleton className="h-24 w-full" />
              </div>
            ) : decision === 'error' ? (
              <ErrorState
                error={session.error}
                onRetry={session.retry}
                retrying={session.retrying}
              />
            ) : (
              <Outlet />
            )}
          </div>
        </main>
        {side ? (
          <SidePanel
            title={side.request.title}
            visible={side.open && sideActive}
            mode={layout.side.mode}
            width={layout.side.width}
            kind="side"
            opener={side.opener}
            onClose={closeSide}
            actions={
              active === 'side' && agent?.open && layout.agent.mode !== 'docked' ? (
                <button
                  type="button"
                  onClick={() => (agent?.collapsed ? panels.expand() : panels.activate('agent'))}
                >
                  {agent?.request.title}로 전환
                </button>
              ) : undefined
            }
          >
            {side.request.children}
          </SidePanel>
        ) : null}
        <AgentPanel
          mode={layout.agent.mode}
          width={layout.agent.width}
          max={layout.agent.max}
          active={agentActive}
          switchSide={active === 'agent' && overlays.includes('side')}
        />
        {agent?.open && agent.collapsed && layout.agent.mode !== 'docked' ? (
          <button className="shell-panel-switch" onClick={panels.expand}>
            에이전트 패널 펴기
          </button>
        ) : null}
      </div>
    </div>
  );
}
