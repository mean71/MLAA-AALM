import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { layoutTokens } from '../../styles/generated/layout-tokens';

export type PanelKind = 'side' | 'agent';
export interface PanelRequest {
  title: string;
  children?: ReactNode;
  wide?: boolean;
}
export interface PanelSlot {
  request: PanelRequest;
  opener: HTMLElement | null;
  open: boolean;
  collapsed: boolean;
}
export interface PanelState {
  slots: Partial<Record<PanelKind, PanelSlot>>;
  order: PanelKind[];
  agentWidth: number;
}
export interface PanelActions {
  open: (kind: PanelKind, request: PanelRequest) => void;
  close: (kind: PanelKind) => void;
  collapse: () => void;
  expand: () => void;
  resizeAgent: (width: number) => void;
  activate: (kind: PanelKind) => void;
}
const PanelContext = createContext<(PanelState & PanelActions) | null>(null);
function savedWidth() {
  try {
    const value = Number(localStorage.getItem('mlaa.agent.width'));
    if (Number.isFinite(value) && value > 0) return value;
  } catch {
    /* 저장소를 쓸 수 없으면 기본 폭 */
  }
  return layoutTokens.sizes['size.panel.agent'];
}
export function ShellPanelsProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<PanelState>(() => ({
    slots: {},
    order: [],
    agentWidth: savedWidth(),
  }));
  const activate = useCallback(
    (kind: PanelKind) =>
      setState((s) => ({ ...s, order: [...s.order.filter((k) => k !== kind), kind] })),
    [],
  );
  const open = useCallback((kind: PanelKind, request: PanelRequest) => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setState((s) => ({
      ...s,
      slots: { ...s.slots, [kind]: { request, opener, open: true, collapsed: false } },
      order: [...s.order.filter((k) => k !== kind), kind],
    }));
  }, []);
  const close = useCallback((kind: PanelKind) => {
    setState((s) => ({
      ...s,
      slots: { ...s.slots, [kind]: s.slots[kind] ? { ...s.slots[kind], open: false } : undefined },
      order: s.order.filter((k) => k !== kind),
    }));
  }, []);
  const collapse = useCallback(
    () =>
      setState((s) => ({
        ...s,
        slots: {
          ...s.slots,
          agent: s.slots.agent ? { ...s.slots.agent, collapsed: true } : undefined,
        },
      })),
    [],
  );
  const expand = useCallback(
    () =>
      setState((s) => ({
        ...s,
        slots: {
          ...s.slots,
          agent: s.slots.agent ? { ...s.slots.agent, open: true, collapsed: false } : undefined,
        },
        order: [...s.order.filter((k) => k !== 'agent'), 'agent'],
      })),
    [],
  );
  const resizeAgent = useCallback((width: number) => {
    try {
      localStorage.setItem('mlaa.agent.width', String(width));
    } catch {
      /* 이번 화면에는 적용 */
    }
    setState((s) => ({ ...s, agentWidth: width }));
  }, []);
  const value = useMemo(
    () => ({ ...state, open, close, collapse, expand, resizeAgent, activate }),
    [state, open, close, collapse, expand, resizeAgent, activate],
  );
  return <PanelContext.Provider value={value}>{children}</PanelContext.Provider>;
}
/** 화면은 열기/넓게 열기만 요청한다. 자리와 표시 폭은 틀이 정한다. */
export function useShellPanels() {
  const value = useContext(PanelContext);
  if (!value) throw new Error('앱 틀 안에서 패널을 열어야 합니다');
  return value;
}
