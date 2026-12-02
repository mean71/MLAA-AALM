import { useRef, useState } from 'react';
import { cn } from '../../lib/cn';
import { Button } from '../base/button';

/** 비교의 한 자리 — 칸 하나의 앞 값과 뒤 값 */
export interface DiffRow {
  id: string;
  label: string;
  before: string;
  after: string;
}

export type DiffMode = 'side' | 'inline';

/** 앞 값이 없으면 더함, 뒤 값이 없으면 뺌, 둘 다 있으면 고침 */
export function diffKind(row: DiffRow): 'add' | 'remove' | 'change' | 'same' {
  if (row.before === row.after) return 'same';
  if (row.before === '') return 'add';
  if (row.after === '') return 'remove';
  return 'change';
}

/** 더함 · 뺌 · 고침 수 */
export function diffCounts(rows: readonly DiffRow[]) {
  const counts = { add: 0, remove: 0, change: 0 };
  for (const row of rows) {
    const kind = diffKind(row);
    if (kind !== 'same') counts[kind] += 1;
  }
  return counts;
}

/**
 * 판 비교(C-DIFF) — 칸마다 앞 값과 뒤 값. 뺀 것은 위험 톤과 「−」, 더한 것은 성공 톤과 「+」로
 * 색과 기호를 함께 쓴다. [이전 바뀐 곳] · [다음 바뀐 곳]으로 바뀐 자리 사이를 옮기고 그 자리를 강조한다.
 */
export function DiffView({
  label,
  rows,
  mode,
  emptyText,
  labels,
}: {
  /** 표의 이름(읽어 주는 말) */
  label: string;
  rows: readonly DiffRow[];
  mode: DiffMode;
  /** 값이 비었을 때의 글 */
  emptyText: string;
  labels: { field: string; before: string; after: string; prev: string; next: string };
}) {
  const [current, setCurrent] = useState(-1);
  const refs = useRef<Array<HTMLTableRowElement | null>>([]);
  const changed = rows.flatMap((row, index) => (diffKind(row) === 'same' ? [] : [index]));
  const at = changed.indexOf(current);
  const move = (step: 1 | -1) => {
    const next =
      at < 0 ? (step > 0 ? changed[0] : changed[changed.length - 1]) : changed[at + step];
    if (next === undefined) return;
    setCurrent(next);
    refs.current[next]?.scrollIntoView?.({ block: 'nearest' });
    refs.current[next]?.focus();
  };
  const value = (text: string, tone: 'before' | 'after', kind: ReturnType<typeof diffKind>) => {
    const marked =
      (tone === 'before' && (kind === 'remove' || kind === 'change')) ||
      (tone === 'after' && (kind === 'add' || kind === 'change'));
    return (
      <span
        className={cn(
          'whitespace-pre-wrap',
          marked && tone === 'before' && 'bg-tone-danger-bg text-tone-danger-fg line-through',
          marked && tone === 'after' && 'bg-tone-success-bg text-tone-success-fg',
          !text && 'text-text-muted no-underline',
        )}
      >
        {marked ? (
          <span aria-hidden="true" className="mr-1 font-mono">
            {tone === 'before' ? '−' : '+'}
          </span>
        ) : null}
        {text || emptyText}
      </span>
    );
  };
  const cell = 'border-b border-table-border px-3 py-2 align-top';
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <Button
          data-design-id="PG-CHG-02:b-prev"
          disabled={changed.length === 0 || at === 0}
          onClick={() => move(-1)}
        >
          {labels.prev}
        </Button>
        <Button
          data-design-id="PG-CHG-02:b-next"
          disabled={changed.length === 0 || at === changed.length - 1}
          onClick={() => move(1)}
        >
          {labels.next}
        </Button>
      </div>
      <div className="overflow-x-auto">
        <table aria-label={label} className="w-full border-collapse text-lg">
          <thead>
            <tr>
              <th
                scope="col"
                className="border-b border-table-border bg-table-header-bg px-3 py-2 text-left text-sm font-bold text-text-muted"
              >
                {labels.field}
              </th>
              {mode === 'side' ? (
                <>
                  <th
                    scope="col"
                    className="border-b border-table-border bg-table-header-bg px-3 py-2 text-left text-sm font-bold text-text-muted"
                  >
                    {labels.before}
                  </th>
                  <th
                    scope="col"
                    className="border-b border-table-border bg-table-header-bg px-3 py-2 text-left text-sm font-bold text-text-muted"
                  >
                    {labels.after}
                  </th>
                </>
              ) : (
                <th
                  scope="col"
                  className="border-b border-table-border bg-table-header-bg px-3 py-2 text-left text-sm font-bold text-text-muted"
                >
                  {labels.before} → {labels.after}
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => {
              const kind = diffKind(row);
              return (
                <tr
                  key={row.id}
                  ref={(element) => {
                    refs.current[index] = element;
                  }}
                  tabIndex={-1}
                  aria-current={current === index ? 'true' : undefined}
                  className={cn(
                    'outline-none',
                    current === index && 'bg-state-selected ring-2 ring-focus-ring ring-inset',
                  )}
                >
                  <th scope="row" className={cn(cell, 'text-left font-semibold text-text-strong')}>
                    {row.label}
                  </th>
                  {mode === 'side' ? (
                    <>
                      <td className={cn(cell, 'text-text-muted')}>
                        {value(row.before, 'before', kind)}
                      </td>
                      <td className={cn(cell, 'text-text-strong')}>
                        {value(row.after, 'after', kind)}
                      </td>
                    </>
                  ) : (
                    <td className={cell}>
                      <span className="flex flex-col gap-1">
                        {kind !== 'add' ? value(row.before, 'before', kind) : null}
                        {kind !== 'remove' ? value(row.after, 'after', kind) : null}
                      </span>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
