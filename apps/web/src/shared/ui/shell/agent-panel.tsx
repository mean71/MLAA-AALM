import { useCallback, useRef } from 'react';
import { layoutTokens } from '../../styles/generated/layout-tokens';
import { t } from '../../i18n/t';
import { Button, IconButton } from '../base/button';
import { Icon } from '../icon/icon';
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
          <IconButton label={t('shell.agent.expand')} onClick={panels.expand}>
            <Icon name="chevronLeft" />
          </IconButton>
          <IconButton label={t('shell.agent.close')} onClick={close}>
            <Icon name="close" />
          </IconButton>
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
            {mode !== 'sheet' ? (
              // 휴대폰 시트에는 접힌 줄이 없다 — 닫기만
              <IconButton label={t('shell.agent.collapse')} onClick={panels.collapse}>
                <Icon name="chevronRight" />
              </IconButton>
            ) : null}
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
