import { Fragment, useCallback, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { cn } from '../../lib/cn';

/** 행렬 칸의 꼴 — 색만이 아니라 기호와 글자로도 가른다 */
export type MatrixTone = 'positive' | 'warning' | 'neutral' | 'empty';

export interface MatrixMark {
  /** 칸에 보이는 기호(● ◐ – 등) — 비면 빈 칸 */
  symbol: string;
  /** 기호의 뜻을 글로(화면 읽기 · 휴대폰 꼴에서 보임) */
  text: string;
  tone: MatrixTone;
  /** 칸을 펼치면 보이는 글(조건 · 까닭 · 근거) — 없으면 펼칠 것이 없다 */
  detail?: ReactNode;
}

export interface MatrixColumn {
  key: string;
  /** 열 머리 */
  header: string;
}

export interface MatrixColumnGroup {
  /** 열 묶음 머리(비면 묶음 머리 없이) */
  label: string;
  columns: readonly MatrixColumn[];
}

export interface MatrixRow {
  key: string;
  /** 줄 머리 — 이름 */
  header: string;
  /** 줄 머리 아래 작은 글(ID 등) */
  sub?: string;
  /** 줄 머리 옆 표지(「사람만」 등) */
  badges?: readonly string[];
}

export interface MatrixGridProps {
  /** 행렬 이름(읽어 주는 말) */
  label: string;
  /** 줄 머리 열의 머리 글 */
  rowHeader: string;
  rows: readonly MatrixRow[];
  groups: readonly MatrixColumnGroup[];
  mark: (row: MatrixRow, column: MatrixColumn) => MatrixMark;
  /** 줄 머리를 펼쳤을 때 줄 아래에 보이는 것 — 없으면 줄 머리를 펼치지 않는다 */
  rowDetail?: (row: MatrixRow) => ReactNode;
  /** 넓은 폭에서 행렬이 차지하는 높이 — 넘치면 안에서 밀어 보고 머리는 남는다 */
  maxHeight?: string;
  /** 화면 설계 항목 ID */
  designId?: string;
  /** 줄 머리 너비(px) */
  rowHeaderWidth?: number;
}

const TONE: Record<MatrixTone, string> = {
  positive: 'text-tone-success-fg',
  warning: 'text-tone-warning-fg',
  neutral: 'text-text-muted',
  empty: 'text-text-subtle',
};

type Open = { row: string; column: string | null } | null;

/**
 * 행렬 — 줄 머리(왼쪽)와 열 머리(위)를 고정하고 칸은 기호 + 글로 보인다. 키보드: 화살표로 칸 이동, Home/End는 줄의 처음 · 끝, Ctrl+Home/End는
 * 행렬의 처음 · 끝, Enter · Space로 칸(또는 줄 머리)을 펼치고 접는다. 펼친 내용은 그 줄 바로 아래에 열린다(누른 칸만). 좁은 폭(휴대폰)에서는 줄마다
 * 카드로 바뀌고, 누른 줄만 열마다 한 줄로 편다. 종류에 묶이지 않는다 — 권한 매트릭스 · CRUD 매트릭스 · 상태 × 사건 표가 같은 부품을 쓴다.
 */
export function MatrixGrid({
  label,
  rowHeader,
  rows,
  groups,
  mark,
  rowDetail,
  maxHeight = '70vh',
  designId,
  rowHeaderWidth = 260,
}: MatrixGridProps) {
  const columns = groups.flatMap((group) => group.columns);
  const grouped = groups.some((group) => group.label);
  const [open, setOpen] = useState<Open>(null);
  const [focus, setFocus] = useState<{ row: number; column: number }>({ row: 0, column: -1 });
  const cells = useRef(new Map<string, HTMLElement>());
  // 고른 칸의 줄 머리 · 열 머리 강조 — 행렬 안에 초점이 있을 때만(처음 열 때는 강조 없음)
  const [active, setActive] = useState(false);
  const current = (row: number, column: number) =>
    active && (row < 0 || focus.row === row) && (column < 0 || focus.column === column);

  const cellRef = useCallback(
    (row: number, column: number) => (node: HTMLElement | null) => {
      const key = row + ':' + column;
      if (node) cells.current.set(key, node);
      else cells.current.delete(key);
    },
    [],
  );

  const move = (row: number, column: number) => {
    const r = Math.max(0, Math.min(rows.length - 1, row));
    const c = Math.max(-1, Math.min(columns.length - 1, column));
    setFocus({ row: r, column: c });
    cells.current.get(r + ':' + c)?.focus();
  };

  const toggle = (row: MatrixRow, column: MatrixColumn | null) => {
    if (column === null && !rowDetail) return;
    if (column !== null && !mark(row, column).detail) return;
    setOpen((now) =>
      now && now.row === row.key && now.column === (column?.key ?? null)
        ? null
        : { row: row.key, column: column?.key ?? null },
    );
  };

  const onKey = (event: KeyboardEvent, rowIndex: number, columnIndex: number) => {
    const keys: Record<string, () => void> = {
      ArrowRight: () => move(rowIndex, columnIndex + 1),
      ArrowLeft: () => move(rowIndex, columnIndex - 1),
      ArrowDown: () => move(rowIndex + 1, columnIndex),
      ArrowUp: () => move(rowIndex - 1, columnIndex),
      Home: () => move(event.ctrlKey ? 0 : rowIndex, -1),
      End: () => move(event.ctrlKey ? rows.length - 1 : rowIndex, columns.length - 1),
      Enter: () => toggle(rows[rowIndex], columnIndex < 0 ? null : columns[columnIndex]),
      ' ': () => toggle(rows[rowIndex], columnIndex < 0 ? null : columns[columnIndex]),
    };
    const action = keys[event.key];
    if (action) {
      event.preventDefault();
      action();
    }
  };

  const tabIndex = (row: number, column: number) =>
    focus.row === row && focus.column === column ? 0 : -1;

  const expanded = (row: MatrixRow): ReactNode => {
    if (!open || open.row !== row.key) return null;
    if (open.column === null) return rowDetail?.(row) ?? null;
    const column = columns.find((c) => c.key === open.column);
    if (!column) return null;
    const m = mark(row, column);
    return (
      <div className="flex flex-col gap-1">
        <p className="font-semibold text-text-strong">
          {row.header} × {column.header} — <span className={TONE[m.tone]}>{m.symbol}</span> {m.text}
        </p>
        {m.detail}
      </div>
    );
  };

  return (
    <div data-design-id={designId}>
      {/* 넓은 폭 — 줄 머리 · 열 머리 고정 행렬 */}
      <div
        className="hidden overflow-auto rounded-card border border-surface-border bg-surface-raised tablet:block"
        style={{ maxHeight }}
      >
        <table
          role="grid"
          aria-label={label}
          className="border-separate border-spacing-0 text-md"
          onFocus={() => setActive(true)}
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setActive(false);
          }}
        >
          <thead>
            {grouped ? (
              <tr>
                <th
                  scope="col"
                  rowSpan={2}
                  className="sticky top-0 left-0 z-30 border-r border-b border-table-border bg-table-header-bg px-3 py-2 text-left align-bottom font-bold text-text-muted"
                  style={{ minWidth: rowHeaderWidth, width: rowHeaderWidth }}
                >
                  {rowHeader}
                </th>
                {groups.map((group, index) => (
                  <th
                    key={group.label + index}
                    scope="colgroup"
                    colSpan={group.columns.length}
                    className="sticky top-0 z-20 h-9 border-b border-l border-table-border bg-table-header-bg px-2 py-1 text-center text-sm font-bold text-text-muted"
                  >
                    {group.label}
                  </th>
                ))}
              </tr>
            ) : null}
            <tr>
              {grouped ? null : (
                <th
                  scope="col"
                  className="sticky top-0 left-0 z-30 border-r border-b border-table-border bg-table-header-bg px-3 py-2 text-left font-bold text-text-muted"
                  style={{ minWidth: rowHeaderWidth, width: rowHeaderWidth }}
                >
                  {rowHeader}
                </th>
              )}
              {columns.map((column, columnIndex) => (
                <th
                  key={column.key}
                  scope="col"
                  data-current={current(-1, columnIndex) && focus.column >= 0 ? 'true' : undefined}
                  className={cn(
                    'sticky z-20 min-w-16 border-b border-l border-table-border px-2 py-2 text-center text-sm font-bold break-keep text-text-strong',
                    grouped ? 'top-9' : 'top-0',
                    current(-1, columnIndex) && focus.column >= 0
                      ? 'bg-state-selected underline'
                      : 'bg-table-header-bg',
                  )}
                >
                  {column.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, rowIndex) => {
              const detail = expanded(row);
              const rowOpen = open?.row === row.key && open.column === null;
              return (
                <Fragment key={row.key}>
                  <tr>
                    <th
                      scope="row"
                      ref={cellRef(rowIndex, -1)}
                      tabIndex={tabIndex(rowIndex, -1)}
                      aria-expanded={rowDetail ? rowOpen : undefined}
                      onClick={() => {
                        setFocus({ row: rowIndex, column: -1 });
                        toggle(row, null);
                      }}
                      onKeyDown={(event) => onKey(event, rowIndex, -1)}
                      data-current={current(rowIndex, -1) ? 'true' : undefined}
                      className={cn(
                        'sticky left-0 z-10 border-r border-b border-surface-divider px-3 py-2 text-left align-top font-normal',
                        // 배경은 하나만 — 고른 칸의 줄이면 고름 색, 아니면 바탕
                        current(rowIndex, -1) ? 'bg-state-selected' : 'bg-surface-raised',
                        rowDetail && 'cursor-pointer hover:bg-state-hover',
                        'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus-ring',
                      )}
                      style={{ minWidth: rowHeaderWidth, width: rowHeaderWidth }}
                    >
                      <span className="block font-semibold break-keep text-text-strong">
                        {row.header}
                      </span>
                      {row.sub ? (
                        <span className="block font-mono text-sm text-text-muted">{row.sub}</span>
                      ) : null}
                      {row.badges?.length ? (
                        <span className="mt-1 flex flex-wrap gap-1">
                          {row.badges.map((badge) => (
                            <span
                              key={badge}
                              className="rounded-md border border-surface-border-strong px-1.5 text-sm text-text-muted"
                            >
                              {badge}
                            </span>
                          ))}
                        </span>
                      ) : null}
                    </th>
                    {columns.map((column, columnIndex) => {
                      const m = mark(row, column);
                      const selected = open?.row === row.key && open.column === column.key;
                      return (
                        <td
                          key={column.key}
                          ref={cellRef(rowIndex, columnIndex)}
                          tabIndex={tabIndex(rowIndex, columnIndex)}
                          aria-label={`${row.header} · ${column.header}: ${m.text}`}
                          aria-expanded={m.detail ? selected : undefined}
                          onClick={() => {
                            setFocus({ row: rowIndex, column: columnIndex });
                            toggle(row, column);
                          }}
                          onKeyDown={(event) => onKey(event, rowIndex, columnIndex)}
                          className={cn(
                            'border-b border-l border-surface-divider px-2 py-2 text-center align-top',
                            m.detail ? 'cursor-pointer hover:bg-state-hover' : null,
                            selected && 'bg-state-selected',
                            'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus-ring',
                          )}
                        >
                          <span
                            aria-hidden="true"
                            className={cn('text-lg leading-none', TONE[m.tone])}
                          >
                            {m.symbol}
                          </span>
                        </td>
                      );
                    })}
                  </tr>
                  {detail ? (
                    <tr>
                      <td
                        colSpan={columns.length + 1}
                        className="border-b border-surface-divider bg-surface-sunken px-4 py-3"
                      >
                        <div className="sticky left-4 max-w-[60rem]">{detail}</div>
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      {/* 좁은 폭 — 줄마다 카드, 누른 줄만 열마다 한 줄 */}
      <ul aria-label={label} className="flex flex-col gap-2 tablet:hidden">
        {rows.map((row) => {
          const rowOpen = open?.row === row.key;
          return (
            <li
              key={row.key}
              className="rounded-card border border-surface-border bg-surface-raised"
            >
              <button
                type="button"
                aria-expanded={rowOpen}
                onClick={() =>
                  setOpen((now) => (now?.row === row.key ? null : { row: row.key, column: null }))
                }
                className="flex w-full flex-col items-start gap-0.5 px-3 py-2 text-left"
              >
                <span className="font-semibold text-text-strong">{row.header}</span>
                {row.sub ? (
                  <span className="font-mono text-sm text-text-muted">{row.sub}</span>
                ) : null}
                <span className="flex flex-wrap gap-x-2 text-sm text-text-muted">
                  {columns.map((column) => {
                    const m = mark(row, column);
                    return m.symbol ? (
                      <span key={column.key}>
                        <span aria-hidden="true" className={TONE[m.tone]}>
                          {m.symbol}
                        </span>{' '}
                        {column.header}
                      </span>
                    ) : null;
                  })}
                </span>
              </button>
              {rowOpen ? (
                <dl className="border-t border-surface-divider px-3 py-2 text-md">
                  {columns.map((column) => {
                    const m = mark(row, column);
                    return (
                      <div key={column.key} className="flex gap-2 py-1">
                        <dt className="w-28 shrink-0 text-text-muted">{column.header}</dt>
                        <dd>
                          <span aria-hidden="true" className={TONE[m.tone]}>
                            {m.symbol || '·'}
                          </span>{' '}
                          {m.text}
                          {m.detail ? (
                            <div className="text-sm text-text-muted">{m.detail}</div>
                          ) : null}
                        </dd>
                      </div>
                    );
                  })}
                  {rowDetail ? <div className="pt-2">{rowDetail(row)}</div> : null}
                </dl>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
