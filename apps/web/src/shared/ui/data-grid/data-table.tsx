import { Fragment, type ReactNode } from 'react';
import { t } from '../../i18n/t';
import { Button } from '../base/button';
import { Skeleton } from '../base/skeleton';

export interface Column<Row> {
  key: string;
  header: string;
  cell: (row: Row) => ReactNode;
  className?: string;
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
  };
  onRowClick?: (row: Row) => void;
  selectedKey?: string;
  rowId?: (row: Row) => string;
  expandedRow?: (row: Row) => ReactNode;
}

/** 목록 표 — 머리 줄 · 줄 · 빈 상태 · 뼈대 · 쪽 넘김 */
export function DataTable<Row>({
  label,
  columns,
  rows,
  rowKey,
  emptyText,
  paging,
  onRowClick,
  selectedKey,
  rowId,
  expandedRow,
}: DataTableProps<Row>) {
  const pages = paging ? Math.max(1, Math.ceil(paging.total / paging.size)) : 1;
  return (
    <div className="flex flex-col gap-2">
      <div className="overflow-x-auto rounded-card border border-surface-border bg-surface-raised">
        <table aria-label={label} className="w-full border-collapse text-lg">
          <thead>
            <tr>
              {columns.map((column) => (
                <th
                  key={column.key}
                  scope="col"
                  className="border-b border-table-border bg-table-header-bg px-3 py-2 text-left text-sm font-bold whitespace-nowrap text-text-muted"
                >
                  {column.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows === undefined ? (
              <tr>
                <td colSpan={columns.length} className="p-3">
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
              <tr>
                <td colSpan={columns.length} className="px-3 py-8 text-center text-text-muted">
                  {emptyText}
                </td>
              </tr>
            ) : (
              rows.map((row) => (
                <Fragment key={rowKey(row)}>
                  <tr
                    id={rowId?.(row)}
                    aria-selected={onRowClick ? selectedKey === rowKey(row) : undefined}
                    className={
                      selectedKey === rowKey(row)
                        ? 'border-l-2 border-state-selected-border bg-state-selected'
                        : 'hover:bg-table-row-hover'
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
                      <td
                        key={column.key}
                        className={
                          'border-b border-surface-divider px-3 py-2 align-top text-text-default ' +
                          (column.className ?? '')
                        }
                      >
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
                </Fragment>
              ))
            )}
          </tbody>
        </table>
      </div>
      {paging && rows !== undefined ? (
        <div className="flex items-center justify-between gap-2 text-md text-text-muted">
          <span aria-live="polite">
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
            <span className="flex items-center gap-2">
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
