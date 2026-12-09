import { useState, type ReactNode } from 'react';

import { DataTable, type Column } from '../../../shared/ui/data-grid/data-table';
import { ErrorState } from '../../../shared/ui/state/state-panel';
import { useScreenDesignRecord } from '../api/screens';
import type { DrawingModel } from '../drawing/model/drawing';
import {
  actionRows,
  itemNames,
  roleRows,
  stateRows,
  validationRows,
  type ActionRow,
  type ItemRef,
  type RoleRow,
  type StateRow,
  type ValidationRow,
} from '../model/screens';

/** 한 쪽에 보이는 줄 — 이보다 많으면 쪽을 나눈다 */
const PAGE_SIZE = 50;

/** 적지 않은 칸의 글 — 흐린 글씨로, 적힌 값과 가른다 */
function Unset({ children }: { children: ReactNode }) {
  return <span className="text-text-muted">{children}</span>;
}

function orUnset(value: string, unset: string): ReactNode {
  return value ? <span className="whitespace-pre-wrap">{value}</span> : <Unset>{unset}</Unset>;
}

/** 줄이 가리키는 구성요소 — 구성요소 표에 있는 번호면 누를 수 있다(그림의 그 번호 강조 · 표의 그 줄로) */
function ItemCell({
  item,
  none,
  onItem,
}: {
  item: ItemRef | null;
  none: string;
  onItem: (no: string) => void;
}) {
  if (!item) return <Unset>{none}</Unset>;
  if (!item.known) return <span className="font-mono">{item.no}</span>;
  return (
    <button
      type="button"
      className="inline-flex items-baseline gap-1.5 rounded-sm text-left text-text-strong hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
      onClick={() => onItem(item.no)}
    >
      <span className="inline-flex h-5 min-w-5 shrink-0 items-center justify-center self-center rounded-full bg-tone-danger-fg px-1 text-xs font-bold text-text-inverse">
        {item.no}
      </span>{' '}
      {item.name}
    </button>
  );
}

/** 표 하나 — 머리(이름과 줄 수) · 표 · 줄이 많으면 쪽 나누기 */
function LineTable<Row extends { key: string }>({
  title,
  label,
  designId,
  columns,
  rows,
  count,
  emptyText,
}: {
  title: string;
  label: string;
  designId: string;
  columns: ReadonlyArray<Column<Row>>;
  rows: readonly Row[] | undefined;
  /** 머리에 보일 줄 수 — 주지 않으면 줄 수 그대로 */
  count?: number;
  emptyText: string;
}) {
  const [page, setPage] = useState(1);
  const total = rows?.length ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const current = Math.min(page, pages);
  const shown =
    rows && total > PAGE_SIZE ? rows.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE) : rows;
  return (
    <section aria-label={title} className="min-w-0">
      <h2 className="mb-2 text-lg font-bold text-text-strong">
        {title}
        {rows ? ` ${count ?? total}` : ''}
      </h2>
      <div data-design-id={designId}>
        <DataTable
          label={label}
          columns={columns}
          rows={shown}
          rowKey={(row) => row.key}
          emptyText={emptyText}
          stack
          paging={
            total > PAGE_SIZE
              ? { page: current, size: PAGE_SIZE, total, showRange: true, onPage: setPage }
              : undefined
          }
        />
      </div>
    </section>
  );
}

/**
 * 본문 탭의 읽기 표 넷 — 동작 · 검증과 문구 · 상태 · 권한별 차이. 화면 설계서의 줄을 따로 읽어 화면 그림 아래에 놓는다.
 * 동작 · 검증 줄의 구성요소를 누르면 그림의 그 번호가 강조되고 구성요소 표의 그 줄로 간다.
 */
export function ScreenDesignTables({
  model,
  onItem,
}: {
  model: DrawingModel;
  onItem: (no: string) => void;
}) {
  const designId = model.head.design_record_id;
  const record = useScreenDesignRecord(designId);
  if (record.isError) {
    return (
      <section aria-label="동작 · 검증 · 상태 · 권한별 차이">
        <ErrorState
          error={record.error}
          onRetry={() => void record.refetch()}
          retrying={record.isFetching}
        />
      </section>
    );
  }
  const ready = !designId || record.data !== undefined;
  const names = itemNames(model);
  const actions = ready ? actionRows(record.data, names) : undefined;
  const validations = ready ? validationRows(record.data, names) : undefined;
  const states = ready ? stateRows(record.data) : undefined;
  const roles = ready ? roleRows(record.data) : undefined;

  const actionColumns: Column<ActionRow>[] = [
    {
      key: 'item',
      header: '구성요소',
      className: 'tablet:min-w-32',
      cell: (row) => <ItemCell item={row.item} none="화면" onItem={onItem} />,
    },
    {
      key: 'trigger',
      header: '계기',
      className: 'tablet:whitespace-nowrap',
      cell: (row) => orUnset(row.trigger, '적지 않음'),
    },
    { key: 'cond', header: '조건', cell: (row) => orUnset(row.cond, '늘') },
    {
      key: 'result',
      header: '결과',
      cell: (row) =>
        row.process || row.message ? (
          <span className="whitespace-pre-wrap">
            {[row.process, row.message ? `「${row.message}」` : ''].filter(Boolean).join(' ')}
          </span>
        ) : (
          <Unset>적지 않음</Unset>
        ),
    },
    { key: 'onFail', header: '실패했을 때', cell: (row) => orUnset(row.onFail, '미정') },
  ];
  const validationColumns: Column<ValidationRow>[] = [
    {
      key: 'item',
      header: '구성요소',
      className: 'tablet:min-w-32',
      cell: (row) => <ItemCell item={row.item} none="적지 않음" onItem={onItem} />,
    },
    { key: 'rule', header: '규칙', cell: (row) => orUnset(row.rule, '적지 않음') },
    { key: 'message', header: '실패 문구', cell: (row) => orUnset(row.message, '적지 않음') },
  ];
  const stateColumns: Column<StateRow>[] = [
    {
      key: 'state',
      header: '상태',
      className: 'tablet:whitespace-nowrap',
      cell: (row) => <span className="font-semibold text-text-strong">{row.state}</span>,
    },
    {
      key: 'text',
      header: '보일 문구',
      cell: (row) => orUnset(row.text, row.missing ? '적지 않음' : '공통 기본 문구'),
    },
    {
      key: 'next',
      header: '다음 행동',
      cell: (row) => (row.missing ? '' : orUnset(row.next, '문구에 들어 있음')),
    },
  ];
  const roleColumns: Column<RoleRow>[] = [
    {
      key: 'role',
      header: '누가',
      className: 'tablet:whitespace-nowrap',
      cell: (row) => <span className="font-semibold text-text-strong">{row.role}</span>,
    },
    { key: 'target', header: '대상', cell: (row) => orUnset(row.target, '적지 않음') },
    {
      key: 'allowed',
      header: '허용',
      className: 'tablet:whitespace-nowrap',
      cell: (row) =>
        row.allowed === null ? <Unset>대상에 풀어 적음</Unset> : row.allowed ? '예' : '아니오',
    },
  ];
  return (
    <>
      <LineTable
        title="동작"
        label="동작 표"
        designId="PG-DSN-12-T1:t-acts"
        columns={actionColumns}
        rows={actions}
        emptyText="적힌 동작 없음"
      />
      <LineTable
        title="검증과 문구"
        label="검증과 문구 표"
        designId="PG-DSN-12-T1:t-vals"
        columns={validationColumns}
        rows={validations}
        emptyText="적힌 검증 없음"
      />
      <LineTable
        title="상태"
        label="상태 표"
        designId="PG-DSN-12-T1:t-states"
        columns={stateColumns}
        rows={states}
        count={states?.filter((row) => !row.missing).length}
        emptyText="적힌 상태 문구 없음"
      />
      <LineTable
        title="권한별 차이"
        label="권한별 차이 표"
        designId="PG-DSN-12-T1:t-roles"
        columns={roleColumns}
        rows={roles}
        emptyText="적힌 차이 없음"
      />
    </>
  );
}
