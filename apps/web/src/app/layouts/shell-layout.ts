import { layoutTokens } from '../../shared/styles/generated/layout-tokens';
import type { MenuMode } from './menu-state';
const t = layoutTokens.sizes;
export type PanelMode = 'absent' | 'docked' | 'overlay' | 'sheet';

/** 펼친 메뉴가 가질 수 있는 너비 — 상한은 본문 최소 폭을 지키도록 화면 폭에 따라 줄어든다 */
export function menuWidthRange(frameWidth: number) {
  const min = t['size.sidebar.width-min'];
  const max = Math.max(
    min,
    Math.min(t['size.sidebar.width-max'], frameWidth - t['size.content.min']),
  );
  return { min, max, initial: t['size.sidebar.width'] };
}
export function shellLayout(input: {
  width: number;
  menu: MenuMode;
  side: boolean;
  wide?: boolean;
  agent: boolean;
  collapsed?: boolean;
  agentWidth: number;
  /** 정해 둔 펼친 메뉴 너비 — 없으면 기본 너비 */
  menuWidth?: number;
}) {
  const { width, menu, side, agent, collapsed, agentWidth } = input;
  const phone = width < layoutTokens.screens.tablet;
  const desktop = width >= layoutTokens.screens.desktop;
  const range = menuWidthRange(width);
  const openWidth = Math.min(Math.max(input.menuWidth ?? range.initial, range.min), range.max);
  const nav = menu === 'open' ? openWidth : menu === 'rail' ? t['size.sidebar.width-icon'] : 0;
  const sideMin = side ? t['size.panel.side-min'] : 0;
  const agentMin = agent ? (collapsed ? t['size.panel.agent-rail'] : t['size.panel.agent-min']) : 0;
  let sideDocked = desktop && side;
  let agentDocked = desktop && agent;
  const available = width - nav - t['size.content.min'];
  if (available < sideMin + agentMin) agentDocked = false;
  if (available < sideMin) sideDocked = false;
  const sidePref = input.wide ? t['size.panel.side-wide'] : t['size.panel.side'];
  const sideWidth = sideDocked
    ? Math.min(sidePref, available - (agentDocked ? agentMin : 0))
    : phone
      ? width
      : Math.min(sidePref, width);
  const preferred = Math.max(agentWidth, t['size.panel.agent-min']);
  const agentMax = available - (sideDocked ? sideWidth : 0);
  const agentDisplay = collapsed ? t['size.panel.agent-rail'] : Math.min(preferred, agentMax);
  const agentShown = agentDocked ? agentDisplay : phone ? width : Math.min(preferred, width);
  const mode = (exists: boolean, docked: boolean): PanelMode =>
    !exists ? 'absent' : docked ? 'docked' : phone ? 'sheet' : 'overlay';
  return {
    nav,
    content: width - nav - (sideDocked ? sideWidth : 0) - (agentDocked ? agentShown : 0),
    side: { mode: mode(side, sideDocked), width: sideWidth },
    agent: {
      mode: mode(agent, agentDocked),
      width: agentShown,
      max: agentDocked ? agentMax : width,
    },
  };
}
