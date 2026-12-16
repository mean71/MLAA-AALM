import { useId, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '../../lib/cn';

export interface TabItem<Id extends string> {
  id: Id;
  label: string;
  count?: number;
  hidden?: boolean;
}

/**
 * 탭 모양
 * - line: 밑줄 탭(기본 — 화면 안 탭)
 * - pills: 둥근 칩(고르면 아래 한 장이 바뀌는 곳)
 * - list: 왼쪽 세로 목록 + 오른쪽 패널(넓은 폭). 좁은 폭에서는 위 가로 칩으로 바뀐다
 * - seg: 작은 탭(분절) — 도구줄 첫 칸에 놓는 보기 바꾸기(바깥 28 · 칸 26 · 글 12 굵게)
 */
export type TabsVariant = 'line' | 'pills' | 'list' | 'seg';

const LIST_CLASS: Record<TabsVariant, string> = {
  line: 'mb-4 flex overflow-x-auto border-b border-surface-border',
  pills: 'mb-4 flex flex-wrap gap-2',
  list: 'flex gap-2 overflow-x-auto pb-1 desktop:flex-col desktop:overflow-visible desktop:pb-0',
  seg: 'inline-flex h-[var(--mlaa-size-control-md)] shrink-0 items-center rounded-sm border border-surface-border bg-surface-raised p-px',
};

function tabClass(variant: TabsVariant, selected: boolean): string {
  if (variant === 'line') {
    return selected
      ? 'border-b-2 border-brand-primary px-3 py-2 font-semibold whitespace-nowrap text-text-strong'
      : 'px-3 py-2 whitespace-nowrap text-text-muted';
  }
  if (variant === 'seg') {
    return cn(
      'h-[var(--mlaa-size-control-sm)] rounded-sm px-2.5 text-md font-semibold whitespace-nowrap',
      selected
        ? 'bg-[color-mix(in_srgb,var(--color-brand-primary)_14%,transparent)] text-text-strong'
        : 'text-text-muted hover:bg-state-hover hover:text-text-strong',
    );
  }
  return cn(
    'rounded-full border px-4 py-2 text-left font-semibold whitespace-nowrap transition-colors',
    variant === 'list' && 'desktop:rounded-card desktop:px-4 desktop:py-3',
    selected
      ? 'border-brand-primary bg-state-selected text-text-strong'
      : 'border-surface-border bg-surface-raised text-text-muted hover:bg-state-hover hover:text-text-strong',
  );
}

/** 탭의 글쇠 이동과 패널 연결을 한곳에서 유지한다. 모르는 건수는 표시하지 않는다. */
export function Tabs<Id extends string>({
  label,
  items,
  value,
  onChange,
  children,
  variant = 'line',
  panelClassName,
  tablistSlot,
}: {
  label: string;
  items: readonly TabItem<Id>[];
  value: Id;
  onChange: (id: Id) => void;
  children: ReactNode;
  variant?: TabsVariant;
  panelClassName?: string;
  /** 탭 줄을 다른 자리(도구줄 첫 칸 등)에 놓는다 — 없으면 패널 바로 위 */
  tablistSlot?: HTMLElement | null;
}) {
  const id = useId();
  const visible = items.filter((item) => !item.hidden);
  const vertical = variant === 'list';
  const tabs = (
    <div
      role="tablist"
      aria-label={label}
      aria-orientation={vertical ? 'vertical' : undefined}
      className={LIST_CLASS[variant]}
    >
      {visible.map((item, index) => (
        <button
          key={item.id}
          type="button"
          role="tab"
          id={id + '-' + item.id}
          aria-label={item.count === undefined ? item.label : `${item.label} ${item.count}`}
          aria-controls={id + '-panel'}
          aria-selected={value === item.id}
          tabIndex={value === item.id ? 0 : -1}
          className={tabClass(variant, value === item.id)}
          onClick={() => onChange(item.id)}
          onKeyDown={(event) => {
            const forward = event.key === 'ArrowRight' || (vertical && event.key === 'ArrowDown');
            const backward = event.key === 'ArrowLeft' || (vertical && event.key === 'ArrowUp');
            const next = forward
              ? (index + 1) % visible.length
              : backward
                ? (index + visible.length - 1) % visible.length
                : event.key === 'Home'
                  ? 0
                  : event.key === 'End'
                    ? visible.length - 1
                    : null;
            if (next !== null) {
              event.preventDefault();
              onChange(visible[next].id);
              document.getElementById(id + '-' + visible[next].id)?.focus();
            }
          }}
        >
          {item.label}
          {item.count !== undefined ? (
            <span aria-hidden="true" className="ml-2 rounded-sm bg-state-hover px-1 text-md">
              {item.count}
            </span>
          ) : null}
        </button>
      ))}
    </div>
  );
  const panel = (
    <div
      role="tabpanel"
      id={id + '-panel'}
      aria-labelledby={id + '-' + value}
      tabIndex={0}
      className={panelClassName}
    >
      {children}
    </div>
  );
  if (vertical) {
    return (
      <div className="grid min-w-0 grid-cols-1 gap-4 desktop:grid-cols-[minmax(0,15rem)_minmax(0,1fr)] desktop:gap-6">
        {tabs}
        {panel}
      </div>
    );
  }
  return (
    <>
      {tablistSlot ? createPortal(tabs, tablistSlot) : tabs}
      {panel}
    </>
  );
}
