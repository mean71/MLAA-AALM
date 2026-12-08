import { fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { expect, test } from 'vitest';
import { DataTable } from './data-table';

interface Row {
  id: string;
  name: string;
  group: string;
}

const ROWS: Row[] = [
  { id: '1', name: '하나', group: '가' },
  { id: '2', name: '둘', group: '가' },
  { id: '3', name: '셋', group: '나' },
];

function Grouped({ continued = false }: { continued?: boolean }) {
  const [collapsed, setCollapsed] = useState<string[]>([]);
  return (
    <DataTable
      label="시험 표"
      columns={[{ key: 'name', header: '이름', cell: (row: Row) => row.name }]}
      rows={ROWS}
      rowKey={(row) => row.id}
      emptyText="없음"
      leadRow={<span>앞 줄</span>}
      groups={{
        keyOf: (row) => row.group,
        header: (key) => `묶음 ${key}`,
        collapsed,
        onToggle: (key) =>
          setCollapsed((old) =>
            old.includes(key) ? old.filter((item) => item !== key) : [...old, key],
          ),
        continuesFromPrevious: continued,
      }}
    />
  );
}

test('묶음 — 열쇠가 바뀌는 자리마다 머리 줄, 누르면 그 묶음 줄만 접힌다', () => {
  render(<Grouped />);
  const table = screen.getByRole('table', { name: '시험 표' });
  expect(within(table).getByText('앞 줄')).toBeInTheDocument();
  const first = within(table).getByRole('button', { name: /묶음 가/ });
  expect(within(table).getByRole('button', { name: /묶음 나/ })).toHaveAttribute(
    'aria-expanded',
    'true',
  );
  expect(within(table).queryByText('이어짐')).toBeNull();
  fireEvent.click(first);
  expect(first).toHaveAttribute('aria-expanded', 'false');
  expect(within(table).queryByText('하나')).toBeNull();
  expect(within(table).queryByText('둘')).toBeNull();
  expect(within(table).getByText('셋')).toBeInTheDocument();
});

test('묶음 — 앞 쪽에서 이어진 첫 묶음 머리에 「이어짐」', () => {
  render(<Grouped continued />);
  expect(screen.getByRole('button', { name: /묶음 가.*이어짐/ })).toBeInTheDocument();
});

test('묶음을 주지 않으면 머리 줄 없이 그대로', () => {
  render(
    <DataTable
      label="평평한 표"
      columns={[{ key: 'name', header: '이름', cell: (row: Row) => row.name }]}
      rows={ROWS}
      rowKey={(row) => row.id}
      emptyText="없음"
    />,
  );
  const table = screen.getByRole('table', { name: '평평한 표' });
  expect(within(table).queryAllByRole('button')).toHaveLength(0);
  expect(within(table).getAllByRole('row')).toHaveLength(4);
});
