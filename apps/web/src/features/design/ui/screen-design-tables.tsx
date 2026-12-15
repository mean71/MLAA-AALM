import { useState, type ReactNode } from 'react';

import type { RecordView } from '../../../shared/api/generated/types.gen';
import { HttpError } from '../../../shared/api/http-error';
import { problemShape } from '../../../shared/api/problem-display';
import { Button } from '../../../shared/ui/base/button';
import { DataTable, type Column } from '../../../shared/ui/data-grid/data-table';
import { ErrorState } from '../../../shared/ui/state/state-panel';
import { linesOf, valuesOf, type FieldValues } from '../../foundation/records';
import { needsRequest, writeDesign, type WriteOutcome } from '../api/screen-writes';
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
import { dropLine, putLine } from '../model/screen-write';
import { DeleteConfirm, RowActions } from './line-actions';
import type { LineTarget } from './screen-panels';
import { useEditGuard } from '../../../shared/ui/edit-guard/edit-guard';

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
  head,
  notice,
}: {
  title: string;
  label: string;
  designId: string;
  columns: ReadonlyArray<Column<Row>>;
  rows: readonly Row[] | undefined;
  /** 머리에 보일 줄 수 — 주지 않으면 줄 수 그대로 */
  count?: number;
  emptyText: string;
  /** 머리 오른쪽(더하기 단추) */
  head?: ReactNode;
  /** 표 위(지우기 확인 · 실패 글) */
  notice?: ReactNode;
}) {
  const [page, setPage] = useState(1);
  const total = rows?.length ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const current = Math.min(page, pages);
  const shown =
    rows && total > PAGE_SIZE ? rows.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE) : rows;
  return (
    <section aria-label={title} className="min-w-0">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold text-text-strong">
          {title}
          {rows ? ` ${count ?? total}` : ''}
        </h2>
        {head}
      </div>
      {notice}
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
export interface TableEditing {
  projectId: string;
  screen: { id: string; title: string };
  /** 옆 패널을 연다 */
  open: (target: LineTarget) => void;
  /** 이 표에서 바로 쓴 뒤 */
  done: (outcome: WriteOutcome) => void;
}

/** 줄 키(l<줄 ID>) → 줄 ID */
const lineIdOf = (key: string) => (key.startsWith('l') ? Number(key.slice(1)) : undefined);

/** 표 안에서 고치는 줄 — 상태 문구 · 권한별 차이 */
interface InlineDraft {
  array: 'scs_lines' | 'scp_lines';
  key: string;
  values: Record<string, string>;
}

function failureText(error: unknown): string {
  if (error instanceof HttpError && problemShape(error) === 'stale-version')
    return '다른 사람이 먼저 고쳤습니다 — 새로 불러왔습니다. 적은 값을 확인하고 다시 저장해 주세요';
  return error instanceof HttpError && error.detail ? error.detail : '저장하지 못했습니다';
}

export function ScreenDesignTables({
  model,
  onItem,
  edit,
}: {
  model: DrawingModel;
  onItem: (no: string) => void;
  /** 고칠 수 있는 상태일 때만 */
  edit?: TableEditing;
}) {
  const designId = model.head.design_record_id;
  const record = useScreenDesignRecord(designId);
  const [removing, setRemoving] = useState<{ array: string; key: string } | null>(null);
  const [inline, setInline] = useState<InlineDraft | null>(null);
  useEditGuard(inline !== null && Object.values(inline.values).some((value) => value !== ''));
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<{ array: string; text: string } | null>(null);

  const write = async (array: string, change: (values: FieldValues) => FieldValues) => {
    if (!edit) return;
    setBusy(true);
    setFailure(null);
    try {
      const view = record.data as RecordView | undefined;
      const outcome = await writeDesign(edit.projectId, edit.screen, view, change(valuesOf(view)), {
        requestKey: crypto.randomUUID(),
        reason: '',
      });
      setRemoving(null);
      setInline(null);
      edit.done(outcome);
    } catch (error) {
      setFailure({ array, text: failureText(error) });
      if (error instanceof HttpError && problemShape(error) === 'stale-version')
        await record.refetch();
    } finally {
      setBusy(false);
    }
  };

  const noticeOf = (array: string, what: string) => (
    <>
      {failure?.array === array ? (
        <p role="alert" className="mb-2 text-tone-danger-fg">
          {failure.text}
        </p>
      ) : null}
      {removing?.array === array ? (
        <DeleteConfirm
          text={`${what} 지울까요?`}
          busy={busy}
          request={needsRequest(record.data as RecordView | undefined)}
          onCancel={() => setRemoving(null)}
          onConfirm={() =>
            void write(array, (values) => dropLine(values, array, lineIdOf(removing.key)!))
          }
        />
      ) : null}
    </>
  );

  const saveInline = () => {
    if (!inline) return;
    const { array, key, values } = inline;
    const lineId = lineIdOf(key);
    void write(array, (current) => {
      const old = linesOf(current, array).find((line) => line.line_id === lineId);
      const next: Record<string, unknown> = { ...old, ...values };
      if (array === 'scp_lines') {
        if (values['scp.allowed']) next['scp.allowed'] = values['scp.allowed'] === '예';
        else delete next['scp.allowed'];
      }
      return putLine(current, array, next, 'line');
    });
  };

  const input = (key: string, label: string) => (
    <input
      aria-label={label}
      className="input h-9 w-full min-w-24 rounded-md border border-surface-border-strong bg-surface-raised px-2 text-text-strong"
      maxLength={key === 'scp.role' ? 200 : 4000}
      value={inline?.values[key] ?? ''}
      onChange={(event) =>
        setInline((old) =>
          old ? { ...old, values: { ...old.values, [key]: event.target.value } } : old,
        )
      }
      onKeyDown={(event) => {
        if (event.key === 'Enter') saveInline();
        if (event.key === 'Escape') setInline(null);
      }}
    />
  );

  const inlineButtons = (
    <span className="flex gap-1">
      <Button
        variant="primary"
        busy={busy}
        disabled={inline?.array === 'scp_lines' && !inline.values['scp.role']?.trim()}
        onClick={saveInline}
      >
        저장
      </Button>
      <Button disabled={busy} onClick={() => setInline(null)}>
        취소
      </Button>
    </span>
  );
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
      cell: (row) =>
        inline?.key === row.key
          ? input('scs.text', `${row.state} — 보일 문구`)
          : orUnset(row.text, row.missing ? '적지 않음' : '공통 기본 문구'),
    },
    {
      key: 'next',
      header: '다음 행동',
      cell: (row) =>
        inline?.key === row.key
          ? input('scs.next', `${row.state} — 다음 행동`)
          : row.missing
            ? ''
            : orUnset(row.next, '문구에 들어 있음'),
    },
  ];
  const roleColumns: Column<RoleRow>[] = [
    {
      key: 'role',
      header: '누가',
      className: 'tablet:whitespace-nowrap',
      cell: (row) =>
        inline?.key === row.key ? (
          input('scp.role', '누가')
        ) : (
          <span className="font-semibold text-text-strong">{row.role}</span>
        ),
    },
    {
      key: 'target',
      header: '보이는 것 / 할 수 있는 것',
      cell: (row) =>
        inline?.key === row.key
          ? input('scp.target', '보이는 것 / 할 수 있는 것')
          : orUnset(row.target, '적지 않음'),
    },
    {
      key: 'allowed',
      header: '허용',
      className: 'tablet:whitespace-nowrap',
      cell: (row) =>
        inline?.key === row.key ? (
          <select
            aria-label="허용"
            className="input h-9 rounded-md border border-surface-border-strong bg-surface-raised px-2 text-text-strong"
            value={inline.values['scp.allowed'] ?? ''}
            onChange={(event) =>
              setInline({
                ...inline,
                values: { ...inline.values, 'scp.allowed': event.target.value },
              })
            }
          >
            <option value="">미정</option>
            <option value="예">예</option>
            <option value="아니오">아니오</option>
          </select>
        ) : row.allowed === null ? (
          <Unset>미정</Unset>
        ) : row.allowed ? (
          '예'
        ) : (
          '아니오'
        ),
    },
  ];
  if (edit) {
    actionColumns.push({
      key: 'do',
      header: '',
      cell: (row) => (
        <RowActions
          name={`동작 ${row.item ? `${row.item.no} ${row.item.name}` : '화면'} ${row.trigger}`}
          onEdit={() => edit.open({ kind: 'action', lineId: lineIdOf(row.key) })}
          onDelete={() => setRemoving({ array: 'sca_lines', key: row.key })}
        />
      ),
    });
    validationColumns.push({
      key: 'do',
      header: '',
      cell: (row) => (
        <RowActions
          name={`검증 ${row.rule}`}
          onEdit={() => edit.open({ kind: 'validation', lineId: lineIdOf(row.key) })}
          onDelete={() => setRemoving({ array: 'scv_lines', key: row.key })}
        />
      ),
    });
    stateColumns.push({
      key: 'do',
      header: '',
      cell: (row) =>
        inline?.key === row.key ? (
          inlineButtons
        ) : (
          <RowActions
            name={`상태 ${row.state}`}
            onEdit={() =>
              setInline({
                array: 'scs_lines',
                key: row.key,
                values: { 'scs.state': row.state, 'scs.text': row.text, 'scs.next': row.next },
              })
            }
          />
        ),
    });
    roleColumns.push({
      key: 'do',
      header: '',
      cell: (row) =>
        inline?.key === row.key ? (
          inlineButtons
        ) : (
          <RowActions
            name={`권한별 차이 ${row.role}`}
            onEdit={() =>
              setInline({
                array: 'scp_lines',
                key: row.key,
                values: {
                  'scp.role': row.role,
                  'scp.target': row.target,
                  'scp.allowed': row.allowed === null ? '' : row.allowed ? '예' : '아니오',
                },
              })
            }
            onDelete={() => setRemoving({ array: 'scp_lines', key: row.key })}
          />
        ),
    });
  }
  const add = (label: string, designId: string, onClick: () => void) =>
    edit ? (
      <Button data-design-id={designId} onClick={onClick}>
        {label}
      </Button>
    ) : undefined;
  // 상태 줄이 하나도 없어도 고칠 수 있게 네 상태를 보인다
  const stateShown =
    edit && states && !states.length
      ? stateRows({ field_values: { scs_lines: [{ 'scs.state': '빈' }] } }).map((row) => ({
          ...row,
          key: `m${row.state}`,
          missing: true,
        }))
      : states;
  const roleShown =
    inline?.array === 'scp_lines' && inline.key === 'new' && roles
      ? [...roles, { key: 'new', role: '', target: '', allowed: null }]
      : roles;
  return (
    <>
      <LineTable
        title="동작"
        label="동작 표"
        designId="PG-DSN-12-T1:t-acts"
        columns={actionColumns}
        rows={actions}
        emptyText="적힌 동작 없음"
        head={add('동작 더하기', 'PG-DSN-12-T1:b-act', () => edit?.open({ kind: 'action' }))}
        notice={noticeOf('sca_lines', '이 동작을')}
      />
      <LineTable
        title="검증과 문구"
        label="검증과 문구 표"
        designId="PG-DSN-12-T1:t-vals"
        columns={validationColumns}
        rows={validations}
        emptyText="적힌 검증 없음"
        head={add('검증 더하기', 'PG-DSN-12-T1:b-val', () => edit?.open({ kind: 'validation' }))}
        notice={noticeOf('scv_lines', '이 검증을')}
      />
      <LineTable
        title="상태"
        label="상태 표"
        designId="PG-DSN-12-T1:t-states"
        columns={stateColumns}
        rows={stateShown}
        count={states?.filter((row) => !row.missing).length}
        emptyText="적힌 상태 문구 없음"
        notice={noticeOf('scs_lines', '이 상태 문구를')}
      />
      <LineTable
        title="권한별 차이"
        label="권한별 차이 표"
        designId="PG-DSN-12-T1:t-roles"
        columns={roleColumns}
        rows={roleShown}
        count={roles?.length}
        emptyText="적힌 차이 없음"
        head={add('차이 더하기', 'PG-DSN-12-T1:b-role', () =>
          setInline({ array: 'scp_lines', key: 'new', values: {} }),
        )}
        notice={noticeOf('scp_lines', '이 권한별 차이를')}
      />
    </>
  );
}
