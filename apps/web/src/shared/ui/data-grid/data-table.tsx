import { Fragment, type ReactNode } from 'react';
import { t } from '../../i18n/t';
import { Button } from '../base/button';
import { Skeleton } from '../base/skeleton';

export interface Column<Row> {
  key: string;
  header: string;
  /** 열 머리 칸에 글 대신 놓는 것(모두 고르기 체크박스 같은 것) — 좁은 폭 카드의 칸 이름은 header 그대로 */
  headerNode?: ReactNode;
  /** 열 머리에 올리면 보이는 도움말 */
  headerTitle?: string;
  cell: (row: Row) => ReactNode;
  className?: string;
  /** false면 좁은 폭 카드(stack)에서 뺀다 — 넓은 폭 표에는 그대로 */
  phone?: boolean;
}

/**
 * 묶음 — 차례대로 놓인 줄을 같은 열쇠끼리 묶어 머리 줄을 넣는다(종류에 묶이지 않는다).
 * 줄은 쓰는 쪽(서버 정렬)이 묶음끼리 붙여 준다 — 표는 열쇠가 바뀌는 자리에 머리를 넣을 뿐이다.
 */
export interface RowGroups<Row> {
  /** 줄의 묶음 열쇠 */
  keyOf: (row: Row) => string;
  /** 머리 줄의 글(묶음 이름 · 수) — 접기 단추 안에 놓인다 */
  header: (key: string, first: Row) => ReactNode;
  /** 접힌 묶음의 열쇠 */
  collapsed: readonly string[];
  onToggle: (key: string) => void;
  /** 이 쪽의 첫 묶음이 앞 쪽에서 이어지면 true — 머리에 「이어짐」을 붙인다 */
  continuesFromPrevious?: boolean;
  /** 머리 줄에 다는 화면 설계 항목 ID */
  designId?: string;
}

export interface DataTableProps<Row> {
  /** 표의 이름(읽어 주는 말) */
  label: string;
  columns: ReadonlyArray<Column<Row>>;
  /** 아직 읽는 중이면 undefined */
  rows: readonly Row[] | undefined;
  rowKey: (row: Row) => string;
  /** 조건에 맞는 줄이 없을 때의 글 */
  emptyText: string;
  /** 빈 글에 다는 화면 설계 항목 ID */
  emptyDesignId?: string;
  /** 쪽 나누기 — 줄이 많은 목록은 한 번에 다 그리지 않는다 */
  paging?: {
    page: number;
    size: number;
    total: number;
    showRange?: boolean;
    onPage: (page: number) => void;
    /** 고를 수 있는 쪽 크기 — 주면 쪽 크기 고르기를 보인다 */
    sizes?: readonly number[];
    onSize?: (size: number) => void;
    /** 화면 설계 항목 ID — 건수 · 쪽 이동에 단다 */
    designIds?: { range?: string; nav?: string };
  };
  onRowClick?: (row: Row) => void;
  selectedKey?: string;
  rowId?: (row: Row) => string;
  expandedRow?: (row: Row) => ReactNode;
  /**
   * 좁은 폭(휴대폰)에서 줄마다 카드로 쌓고 칸 이름을 값 앞에 둔다 — 가로 굴림을 만들지 않는다.
   * 넓은 폭에서는 보통 표와 같다.
   */
  stack?: boolean;
  /** 묶음 머리 줄 — 주지 않으면 줄을 그대로 늘어놓는다 */
  groups?: RowGroups<Row>;
  /** 머리 줄 바로 아래 한 줄(빠른 줄 같은 입력 줄) — 줄이 없어도 보인다 */
  leadRow?: ReactNode;
}

/** 쌓는 표(stack)의 좁은 폭 · 넓은 폭 모양 — 주지 않으면 보통 표 */
const STACK = {
  frame:
    'tablet:overflow-x-auto tablet:rounded-card tablet:border tablet:border-surface-border tablet:bg-surface-raised',
  table: 'block tablet:table',
  head: 'hidden tablet:table-header-group',
  body: 'flex flex-col gap-3 tablet:table-row-group',
  row: 'block rounded-card border border-surface-border bg-surface-raised p-3 tablet:table-row tablet:rounded-none tablet:border-0 tablet:p-0',
  cell: 'block py-1 tablet:table-cell tablet:border-b tablet:border-surface-divider tablet:px-3 tablet:py-2',
  full: 'block rounded-card border border-surface-border bg-surface-raised tablet:table-row tablet:rounded-none tablet:border-0',
} as const;

/** 목록 표 — 머리 줄 · 줄 · 빈 상태 · 뼈대 · 쪽 넘김 */
export function DataTable<Row>({
  label,
  columns,
  rows,
  rowKey,
  emptyText,
  emptyDesignId,
  paging,
  onRowClick,
  selectedKey,
  rowId,
  expandedRow,
  stack = false,
  groups,
  leadRow,
}: DataTableProps<Row>) {
  const pages = paging ? Math.max(1, Math.ceil(paging.total / paging.size)) : 1;
  const cellClass = (column: Column<Row>) =>
    stack
      ? STACK.cell +
        ' align-top text-text-default ' +
        (column.phone === false ? 'hidden ' : '') +
        (column.className ?? '')
      : 'border-b border-surface-divider px-3 py-2 align-top text-text-default ' +
        (column.className ?? '');
  return (
    <div className="flex flex-col gap-2">
      <div
        className={
          stack
            ? STACK.frame
            : 'overflow-x-auto rounded-card border border-surface-border bg-surface-raised'
        }
      >
        <table
          aria-label={label}
          className={'w-full border-collapse text-lg ' + (stack ? STACK.table : '')}
        >
          <thead className={stack ? STACK.head : undefined}>
            <tr>
              {columns.map((column) => (
                <th
                  key={column.key}
                  scope="col"
                  className="border-b border-table-border bg-table-header-bg px-3 py-2 text-left text-sm font-bold whitespace-nowrap text-text-muted"
                >
                  {column.headerNode !== undefined ? (
                    column.headerNode
                  ) : column.headerTitle ? (
                    <span title={column.headerTitle}>{column.header}</span>
                  ) : (
                    column.header
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className={stack ? STACK.body : undefined}>
            {leadRow && rows !== undefined ? (
              <tr className={stack ? STACK.full : undefined}>
                <td
                  colSpan={columns.length}
                  className={
                    'border-b border-surface-divider bg-surface-sunken px-3 py-2 ' +
                    (stack ? 'block tablet:table-cell' : '')
                  }
                >
                  {leadRow}
                </td>
              </tr>
            ) : null}
            {rows === undefined ? (
              <tr className={stack ? STACK.full : undefined}>
                <td
                  colSpan={columns.length}
                  className={'p-3 ' + (stack ? 'block tablet:table-cell' : '')}
                >
                  <div
                    role="status"
                    aria-label={t('common.loading')}
                    className="flex flex-col gap-2"
                  >
                    <Skeleton className="h-6 w-full" />
                    <Skeleton className="h-6 w-full" />
                    <Skeleton className="h-6 w-full" />
                  </div>
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr className={stack ? STACK.full : undefined}>
                <td
                  colSpan={columns.length}
                  data-design-id={emptyDesignId}
                  className={
                    'px-3 py-8 text-center text-text-muted ' +
                    (stack ? 'block tablet:table-cell' : '')
                  }
                >
                  {emptyText}
                </td>
              </tr>
            ) : (
              rows.map((row, index) => {
                const groupKey = groups?.keyOf(row);
                const startsGroup =
                  groups !== undefined &&
                  (index === 0 || groups.keyOf(rows[index - 1] as Row) !== groupKey);
                const folded = groupKey !== undefined && !!groups?.collapsed.includes(groupKey);
                return (
                  <Fragment key={rowKey(row)}>
                    {startsGroup && groups && groupKey !== undefined ? (
                      <tr className={stack ? STACK.full : undefined}>
                        <th
                          scope="colgroup"
                          colSpan={columns.length}
                          data-design-id={groups.designId}
                          className={
                            'border-b border-surface-divider bg-table-header-bg px-3 py-1 text-left font-semibold text-text-strong ' +
                            (stack ? 'block tablet:table-cell' : '')
                          }
                        >
                          <button
                            type="button"
                            aria-expanded={!folded}
                            className="flex w-full items-center gap-2 rounded-sm text-left"
                            onClick={() => groups.onToggle(groupKey)}
                          >
                            <span aria-hidden="true">{folded ? '▸' : '▾'}</span>
                            {groups.header(groupKey, row)}
                            {index === 0 && groups.continuesFromPrevious ? (
                              <span className="text-sm font-regular text-text-muted">이어짐</span>
                            ) : null}
                          </button>
                        </th>
                      </tr>
                    ) : null}
                    {folded ? null : (
                      <>
                        <tr
                          id={rowId?.(row)}
                          aria-selected={onRowClick ? selectedKey === rowKey(row) : undefined}
                          className={
                            (stack ? STACK.row + ' ' : '') +
                            (selectedKey === rowKey(row)
                              ? 'border-l-2 border-state-selected-border bg-state-selected'
                              : 'hover:bg-table-row-hover')
                          }
                          onClick={
                            onRowClick
                              ? (event) => {
                                  if (
                                    !(event.target as HTMLElement).closest(
                                      'form,button,a,input,select,textarea,summary,label',
                                    )
                                  )
                                    onRowClick(row);
                                }
                              : undefined
                          }
                        >
                          {columns.map((column) => (
                            <td key={column.key} className={cellClass(column)}>
                              {stack ? (
                                <span className="block text-sm text-text-subtle tablet:hidden">
                                  {column.header}
                                </span>
                              ) : null}
                              {column.cell(row)}
                            </td>
                          ))}
                        </tr>
                        {expandedRow?.(row) ? (
                          <tr>
                            <td
                              colSpan={columns.length}
                              className="border-b border-surface-divider bg-surface-raised p-3"
                            >
                              {expandedRow(row)}
                            </td>
                          </tr>
                        ) : null}
                      </>
                    )}
                  </Fragment>
                );
              })
            )}
          </tbody>
        </table>
      </div>
      {paging && rows !== undefined ? (
        <div className="flex items-center justify-between gap-2 text-md text-text-muted">
          <span aria-live="polite" data-design-id={paging.designIds?.range}>
            {paging.showRange ? (
              <>
                {paging.total}건 가운데{' '}
                {paging.total === 0 ? 0 : (paging.page - 1) * paging.size + 1}–
                {Math.min(paging.page * paging.size, paging.total)}
              </>
            ) : (
              t('grid.count', { total: paging.total })
            )}
          </span>
          {paging.sizes && paging.onSize ? (
            <span className="ml-auto flex items-center gap-2">
              <span aria-hidden="true">{t('grid.size')}</span>
              <select
                aria-label={t('grid.size')}
                className="input h-8 rounded-md border border-surface-border-strong bg-surface-raised px-2 text-text-strong"
                value={paging.size}
                onChange={(event) => paging.onSize?.(Number(event.target.value))}
              >
                {paging.sizes.map((size) => (
                  <option key={size} value={size}>
                    {t('grid.sizeOption', { size })}
                  </option>
                ))}
              </select>
            </span>
          ) : null}
          {pages > 1 ? (
            <span className="flex items-center gap-2" data-design-id={paging.designIds?.nav}>
              <Button disabled={paging.page <= 1} onClick={() => paging.onPage(1)}>
                처음
              </Button>
              <Button disabled={paging.page <= 1} onClick={() => paging.onPage(paging.page - 1)}>
                {t('grid.prev')}
              </Button>
              <span>{t('grid.page', { page: paging.page, pages })}</span>
              <Button
                disabled={paging.page >= pages}
                onClick={() => paging.onPage(paging.page + 1)}
              >
                {t('grid.next')}
              </Button>
              <Button disabled={paging.page >= pages} onClick={() => paging.onPage(pages)}>
                끝
              </Button>
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
