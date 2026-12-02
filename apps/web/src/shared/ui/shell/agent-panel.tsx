import { useCallback, useRef } from 'react';
import { layoutTokens } from '../../styles/generated/layout-tokens';
import { Button } from '../base/button';
import { SidePanel } from './side-panel';
import { useShellPanels } from './panels';
export function AgentPanel({
  mode,
  width,
  max,
  active,
  switchSide,
}: {
  mode: 'absent' | 'docked' | 'overlay' | 'sheet';
  width: number;
  max: number;
  active: boolean;
  switchSide?: boolean;
}) {
  const panels = useShellPanels();
  const slot = panels.slots.agent;
  const closePanel = panels.close;
  const close = useCallback(() => closePanel('agent'), [closePanel]);
  const drag = useRef<{ x: number; width: number } | null>(null);
  if (!slot) return null;
  const minimum = layoutTokens.sizes['size.panel.agent-min'];
  const resize = (value: number) =>
    panels.resizeAgent(Math.min(Math.max(value, minimum), Math.max(minimum, max)));
  return (
    <>
      {slot.open && slot.collapsed && mode === 'docked' ? (
        <aside data-shell-region="agent" className="shell-agent-rail" style={{ gridColumn: 4 }}>
          <Button onClick={panels.expand} aria-label="에이전트 패널 펴기">
            펴기
          </Button>
          <Button onClick={close} aria-label="에이전트 패널 닫기">
            닫기
          </Button>
        </aside>
      ) : null}
      <SidePanel
        title={slot.request.title}
        visible={slot.open && !slot.collapsed && active}
        mode={mode}
        width={width}
        kind="agent"
        opener={slot.opener}
        onClose={close}
        actions={
          <>
            {' '}
            {switchSide ? (
              <Button onClick={() => panels.activate('side')}>
                {panels.slots.side?.request.title}로 전환
              </Button>
            ) : null}
            <Button onClick={panels.collapse} aria-label="에이전트 패널 접기">
              접기
            </Button>
          </>
        }
      >
        {mode !== 'sheet' ? (
          <div
            role="separator"
            aria-label="에이전트 패널 폭"
            aria-orientation="vertical"
            aria-valuemin={minimum}
            aria-valuemax={Math.max(minimum, max)}
            aria-valuenow={width}
            tabIndex={0}
            className="shell-agent-resize"
            onKeyDown={(event) => {
              const step = layoutTokens.sizes['space.4'];
              if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
                event.preventDefault();
                resize(width + (event.key === 'ArrowLeft' ? step : -step));
              }
            }}
            onPointerDown={(event) => {
              drag.current = { x: event.clientX, width };
              event.currentTarget.setPointerCapture(event.pointerId);
            }}
            onPointerMove={(event) => {
              if (drag.current) resize(drag.current.width + drag.current.x - event.clientX);
            }}
            onPointerUp={() => {
              drag.current = null;
            }}
            onPointerCancel={() => {
              drag.current = null;
            }}
          />
        ) : null}
        {slot.request.children}
      </SidePanel>
    </>
  );
}
