import { Fragment, useId, useState, type ReactNode } from 'react';
import { t } from '../../../../shared/i18n/t';
import { Icon } from '../../../../shared/ui/icon/icon';

export interface StackColumn<Row> {
  key: string;
  header: string;
  cell: (row: Row) => ReactNode;
}

/**
 * 쌓이는 표 — 넓은 폭에서는 표, 좁은 폭(휴대폰)에서는 줄마다 카드로 쌓고 칸 이름을 값 앞에 둔다.
 * 가로 스크롤을 만들지 않는다. expand를 주면 첫 칸이 펼침 단추가 되고, 누른 줄만 펼친다.
 */
export function StackTable<Row>({
  label,
  columns,
  rows,
  rowKey,
  expand,
}: {
  label: string;
  columns: ReadonlyArray<StackColumn<Row>>;
  rows: readonly Row[];
  rowKey: (row: Row) => string;
  expand?: { name: (row: Row) => string; body: (row: Row) => ReactNode | null };
}) {
  const id = useId();
  const [opened, setOpened] = useState<string | null>(null);
  return (
    <table
      aria-label={label}
      className="block w-full border-collapse text-lg tablet:table tablet:rounded-card tablet:border tablet:border-surface-border tablet:bg-surface-raised"
    >
      <thead className="hidden tablet:table-header-group">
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
      <tbody className="flex flex-col gap-3 tablet:table-row-group">
        {rows.map((row) => {
          const key = rowKey(row);
          const body = expand?.body(row) ?? null;
          const isOpen = opened === key && body !== null;
          const panelId = `${id}-${key}`;
          return (
            <Fragment key={key}>
              <tr className="block rounded-card border border-surface-border bg-surface-raised p-3 tablet:table-row tablet:rounded-none tablet:border-0 tablet:bg-transparent tablet:p-0">
                {columns.map((column, index) => (
                  <td
                    key={column.key}
                    className="block py-1 align-top text-text-default tablet:table-cell tablet:border-b tablet:border-surface-divider tablet:px-3 tablet:py-2"
                  >
                    <span className="block text-sm text-text-subtle tablet:hidden">
                      {column.header}
                    </span>
                    {index === 0 && expand && body !== null ? (
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        aria-controls={panelId}
                        aria-label={t('about.tour.expand', { name: expand.name(row) })}
                        onClick={() => setOpened(isOpen ? null : key)}
                        className="flex w-full items-start gap-1 rounded-md text-left hover:text-text-strong"
                      >
                        <span className="mt-1">
                          <Icon name={isOpen ? 'chevronDown' : 'chevronRight'} size="sm" />
                        </span>
                        <span>{column.cell(row)}</span>
                      </button>
                    ) : index === 0 && expand ? (
                      <span className="block pl-5">{column.cell(row)}</span>
                    ) : (
                      column.cell(row)
                    )}
                  </td>
                ))}
              </tr>
              {isOpen ? (
                <tr id={panelId} className="block tablet:table-row">
                  <td
                    colSpan={columns.length}
                    className="block rounded-card bg-surface-raised p-3 tablet:table-cell tablet:rounded-none tablet:border-b tablet:border-surface-divider"
                  >
                    {body}
                  </td>
                </tr>
              ) : null}
            </Fragment>
          );
        })}
      </tbody>
    </table>
  );
}
