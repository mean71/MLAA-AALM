import { useId, type ReactNode } from 'react';

export interface TabItem<Id extends string> {
  id: Id;
  label: string;
  count?: number;
  hidden?: boolean;
}

/** 탭의 글쇠 이동과 패널 연결을 한곳에서 유지한다. 모르는 건수는 표시하지 않는다. */
export function Tabs<Id extends string>({
  label,
  items,
  value,
  onChange,
  children,
}: {
  label: string;
  items: readonly TabItem<Id>[];
  value: Id;
  onChange: (id: Id) => void;
  children: ReactNode;
}) {
  const id = useId();
  const visible = items.filter((item) => !item.hidden);
  return (
    <>
      <div
        role="tablist"
        aria-label={label}
        className="mb-4 flex overflow-x-auto border-b border-surface-border"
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
            className={
              value === item.id
                ? 'border-b-2 border-brand-primary px-3 py-2 font-semibold whitespace-nowrap text-text-strong'
                : 'px-3 py-2 whitespace-nowrap text-text-muted'
            }
            onClick={() => onChange(item.id)}
            onKeyDown={(event) => {
              const next =
                event.key === 'ArrowRight'
                  ? (index + 1) % visible.length
                  : event.key === 'ArrowLeft'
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
      <div role="tabpanel" id={id + '-panel'} aria-labelledby={id + '-' + value} tabIndex={0}>
        {children}
      </div>
    </>
  );
}
