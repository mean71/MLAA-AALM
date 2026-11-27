import type { ReactNode } from 'react';
import { t } from '../../i18n/t';
import { Button } from '../base/button';
import { Skeleton } from '../base/skeleton';

export interface Column<Row> {
  key: string;
  header: string;
  cell: (row: Row) => ReactNode;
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
  paging?: { page: number; size: number; total: number; onPage: (page: number) => void };
}

/** 목록 표 — 머리 줄 · 줄 · 빈 상태 · 뼈대 · 쪽 넘김 */
export function DataTable<Row>({
  label,
  columns,
  rows,
  rowKey,
  emptyText,
  paging,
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
                <tr key={rowKey(row)} className="hover:bg-table-row-hover">
                  {columns.map((column) => (
                    <td
                      key={column.key}
                      className="border-b border-surface-divider px-3 py-2 align-top text-text-default"
                    >
                      {column.cell(row)}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      {paging && rows !== undefined ? (
        <div className="flex items-center justify-between gap-2 text-md text-text-muted">
          <span aria-live="polite">{t('grid.count', { total: paging.total })}</span>
          {pages > 1 ? (
            <span className="flex items-center gap-2">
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
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
