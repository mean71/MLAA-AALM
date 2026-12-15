import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { t, type MessageKey } from '../../shared/i18n/t';
import { cn } from '../../shared/lib/cn';
import { PALETTES } from '../../shared/styles/generated/palettes';
import { APPEARANCES, type Appearance } from '../../shared/theme/theme-resolver';
import { useTheme } from '../../shared/theme/use-theme';
import { IconButton } from '../../shared/ui/base/button';
import { Icon } from '../../shared/ui/icon/icon';
import { useDismissLayer } from '../../shared/ui/shell/dismiss-layer';

const APPEARANCE_LABEL: Record<Appearance, MessageKey> = {
  light: 'shell.theme.light',
  dark: 'shell.theme.dark',
  system: 'shell.theme.system',
};

const OPTION =
  'flex cursor-pointer items-center gap-2 rounded-row px-2 py-1 text-lg text-text-default hover:bg-state-hover has-checked:bg-state-selected has-checked:font-bold has-focus-visible:outline-2 has-focus-visible:outline-focus-ring';

/**
 * 테마 고르기 — 상단 바의 단추를 누르면 작은 창에서 모양(밝게 · 어둡게 · 기기 따름)과 색 테마를 따로 고른다.
 * 고르면 바로 바뀌고 이 기기에 기억한다. 색 테마의 목록 · 값은 토큰 데이터에서 온다. 닫힘: Esc · 바깥 누름
 */
export function ThemeMenu() {
  const { appearance, applied, setAppearance, palette, setPalette } = useTheme();
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const group = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismissLayer(open, close, 20);
  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    };
    window.addEventListener('pointerdown', onPointer);
    return () => window.removeEventListener('pointerdown', onPointer);
  }, [open]);
  return (
    <div ref={rootRef} className="relative">
      <IconButton
        label={t('shell.theme.open')}
        data-design-id="PG-COM-01:b-theme"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((before) => !before)}
      >
        <Icon name={applied === 'dark' ? 'moon' : 'sun'} />
      </IconButton>
      {open ? (
        <div
          id={panelId}
          className="absolute top-full right-0 z-dropdown mt-1 flex w-56 flex-col gap-2 rounded-card border border-surface-border bg-surface-popover p-2 shadow-panel"
        >
          <fieldset className="flex flex-col gap-1">
            <legend className="px-2 pb-1 text-sm text-text-muted">
              {t('shell.theme.appearance')}
            </legend>
            {APPEARANCES.map((value) => (
              <label key={value} className={OPTION}>
                <input
                  type="radio"
                  className="sr-only"
                  name={group + '-appearance'}
                  checked={appearance === value}
                  onChange={() => setAppearance(value)}
                />
                <span className="min-w-0 flex-1">{t(APPEARANCE_LABEL[value])}</span>
                {appearance === value ? <Icon name="check" size="sm" /> : null}
              </label>
            ))}
          </fieldset>
          <fieldset className="flex flex-col gap-1 border-t border-surface-border pt-2">
            <legend className="px-2 pb-1 text-sm text-text-muted">
              {t('shell.theme.palette')}
            </legend>
            {PALETTES.map((option) => (
              <label key={option.id} className={OPTION}>
                <input
                  type="radio"
                  className="sr-only"
                  name={group + '-palette'}
                  checked={palette === option.id}
                  onChange={() => setPalette(option.id)}
                />
                <span
                  aria-hidden="true"
                  data-palette-swatch={option.id}
                  className={cn('palette-swatch size-4 shrink-0 rounded-full')}
                />
                <span className="min-w-0 flex-1">{option.name}</span>
                {palette === option.id ? <Icon name="check" size="sm" /> : null}
              </label>
            ))}
          </fieldset>
        </div>
      ) : null}
    </div>
  );
}
