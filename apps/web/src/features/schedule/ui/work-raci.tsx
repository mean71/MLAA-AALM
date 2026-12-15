import { useRef, useState, type KeyboardEvent } from 'react';
import { Link } from 'react-router';

import type { WorkItem } from '../../../shared/api/generated/types.gen';
import { HttpError } from '../../../shared/api/http-error';
import { MEDIA, useMediaQuery } from '../../../shared/hooks/use-media-query';
import { cn } from '../../../shared/lib/cn';
import { Button } from '../../../shared/ui/base/button';
import { SelectField } from '../../../shared/ui/base/field';
import { DataTable, type Column } from '../../../shared/ui/data-grid/data-table';
import { ErrorState, errorMessage } from '../../../shared/ui/state/state-panel';
import { useAssign, useWorkItems, useWorkRefresh, type WorkListQuery } from '../api/work';
import { hasChildren } from '../model/work';

const SCREEN = 'PG-SCH-06';
const PAGE_SIZES = [25, 50, 100] as const;

const depthOf = (item: WorkItem) => Math.max(0, (item.wbs_no ?? '').split('.').length - 1);

/**
 * 책임 배정(작업 쪽) — 작업 × 구성원 행렬. 칸의 R은 그 작업의 담당이다.
 * 칸을 누르면 담당을 정하고, 담당인 칸을 누르면 한 번 확인한 뒤 해제한다 — 작업 상세의 [담당 지정]과 같은 쓰기.
 * 한 쪽에 50줄씩 서버에서 읽는다.
 */
export function WorkRaci({
  projectId,
  query,
  members,
  canAssign,
  selectedId,
  onSelect,
}: {
  projectId: string;
  query: Omit<WorkListQuery, 'page' | 'size' | 'sort' | 'parent'>;
  members: ReadonlyMap<string, string>;
  canAssign: boolean;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
}) {
  const [page, setPage] = useState(1);
  const [size, setSize] = useState<number>(50);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [release, setRelease] = useState<WorkItem | null>(null);
  const requestKey = useRef<string | null>(null);
  const wide = useMediaQuery(MEDIA.tablet);
  const write = useAssign();
  const refresh = useWorkRefresh();
  const list = useWorkItems(projectId, { ...query, page, size });
  const rows = list.data?.items;
  const people = [...members];
  const nameOf = (id: string) => members.get(id) || '이름을 읽지 못함';

  /** 담당을 정하거나(memberId) 푼다(null) — 지금의 직접 담당을 읽어 그 줄을 끊고 새로 잇는다 */
  const assign = async (item: WorkItem, memberId: string | null) => {
    setBusy(true);
    setError(null);
    setNote(null);
    try {
      requestKey.current ??= crypto.randomUUID();
      const done = await write(item.id, memberId, requestKey.current);
      requestKey.current = null;
      setRelease(null);
      if (!memberId) setNote('담당을 해제했습니다');
      else if (done.shown) setNote('담당을 정했습니다');
      else
        setError(
          `${nameOf(memberId)} 님을 담당으로 적었지만 연결된 업무 계정이 없어 담당으로 보이지 않습니다 — 업무 계정을 연결하거나 다른 구성원을 정합니다`,
        );
      await refresh();
    } catch (cause) {
      if (cause instanceof HttpError && cause.status !== 0) requestKey.current = null;
      setError(
        (cause instanceof HttpError && (cause.errors[0]?.message || cause.detail)) ||
          errorMessage(cause),
      );
      if (cause instanceof HttpError && cause.status === 409) await refresh();
    } finally {
      setBusy(false);
    }
  };

  const press = (item: WorkItem, memberId: string) => {
    const held = item.assignee?.member_id === memberId && !item.assignee.inherited;
    if (held) {
      setNote(null);
      setError(null);
      setRelease(item);
    } else void assign(item, memberId);
  };

  /** 칸 사이를 화살표로 옮긴다 */
  const move = (event: KeyboardEvent<HTMLElement>) => {
    const step = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[
      event.key
    ];
    const at = (event.target as HTMLElement).dataset.cell?.split(':').map(Number);
    if (!step || !at) return;
    const next = event.currentTarget.querySelector<HTMLElement>(
      `[data-cell="${at[0] + step[0]}:${at[1] + step[1]}"]`,
    );
    if (next) {
      event.preventDefault();
      next.focus();
    }
  };

  const number: Column<WorkItem> = {
    key: 'wbs_no',
    header: '번호',
    className: 'whitespace-nowrap',
    cell: (row) => (
      <span className="font-mono text-text-muted" style={{ paddingLeft: depthOf(row) * 12 }}>
        {row.wbs_no}
      </span>
    ),
  };
  const work: Column<WorkItem> = {
    key: 'work',
    header: '작업',
    className: 'min-w-56',
    cell: (row) => (
      <Link
        className={cn(
          'text-text-link underline-offset-2 hover:underline',
          hasChildren(row) && 'font-semibold',
        )}
        to={`/projects/${projectId}/work/${row.id}`}
        onClick={(event) => event.stopPropagation()}
      >
        {row.title}
      </Link>
    ),
  };
  const index = new Map((rows ?? []).map((row, at) => [row.id, at]));
  const matrix: Column<WorkItem>[] = [
    number,
    work,
    ...people.map(([memberId, name], col): Column<WorkItem> => {
      const count = (rows ?? []).filter((row) => row.assignee?.member_id === memberId).length;
      return {
        key: memberId,
        header: `${name || '이름을 읽지 못함'} · ${count}`,
        className: 'text-center whitespace-nowrap',
        cell: (row) => {
          const held = row.assignee?.member_id === memberId;
          const inherited = held && !!row.assignee?.inherited;
          const gap = held && row.assignee?.can_edit === false;
          const mark = held ? (inherited ? 'R · 물려받음' : 'R') + (gap ? ' !' : '') : '';
          const label = `${row.wbs_no ?? ''} ${row.title ?? ''} — ${name}: ${
            held ? (inherited ? '담당(상위에서 물려받음)' : '담당') : '담당 아님'
          }${gap ? ' · 담당인데 이 프로젝트의 작업을 고칠 권한이 없음' : ''}`;
          if (!canAssign)
            return held ? (
              <span
                aria-label={label}
                className={cn('font-bold', gap ? 'text-tone-warning-fg' : 'text-text-strong')}
              >
                {mark}
              </span>
            ) : (
              <span aria-label={label} className="text-text-subtle">
                ·
              </span>
            );
          return (
            <button
              type="button"
              data-cell={`${index.get(row.id) ?? 0}:${col}`}
              aria-label={label}
              aria-pressed={held}
              disabled={busy}
              title={held && !inherited ? '누르면 담당을 해제합니다' : '누르면 담당으로 정합니다'}
              className={cn(
                'min-h-8 min-w-10 rounded-sm border px-2 font-bold',
                held
                  ? gap
                    ? 'border-tone-warning-border bg-state-selected text-tone-warning-fg'
                    : 'border-brand-primary bg-state-selected text-text-strong'
                  : 'border-transparent text-text-subtle hover:border-surface-border hover:bg-state-hover',
              )}
              onClick={(event) => {
                event.stopPropagation();
                press(row, memberId);
              }}
            >
              {mark || '·'}
            </button>
          );
        },
      };
    }),
  ];
  const cards: Column<WorkItem>[] = [
    number,
    work,
    {
      key: 'assignee',
      header: '담당',
      cell: (row) =>
        canAssign ? (
          <SelectField
            label="담당 지정"
            aria-label={`담당 지정 — ${row.wbs_no ?? ''} ${row.title ?? ''}`}
            value={row.assignee && !row.assignee.inherited ? row.assignee.member_id : ''}
            disabled={busy}
            onClick={(event) => event.stopPropagation()}
            onChange={(event) => void assign(row, event.target.value || null)}
          >
            <option value="">
              {row.assignee?.inherited
                ? `${nameOf(row.assignee.member_id)}(물려받음)`
                : '담당 없음'}
            </option>
            {people.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </SelectField>
        ) : row.assignee ? (
          nameOf(row.assignee.member_id)
        ) : (
          '담당 없음'
        ),
    },
  ];
  const none = (rows ?? []).filter((row) => !row.assignee).length;
  /** 담당인데 이 프로젝트의 작업을 고칠 권한이 없는 구성원 — 구성원 ID → 이 쪽에서 맡은 작업 수 */
  const gaps = new Map<string, number>();
  for (const row of rows ?? [])
    if (row.assignee?.can_edit === false)
      gaps.set(row.assignee.member_id, (gaps.get(row.assignee.member_id) ?? 0) + 1);
  const gapCount = [...gaps.values()].reduce((sum, count) => sum + count, 0);

  if (list.isError)
    return (
      <ErrorState
        error={list.error}
        title="책임 배정을 불러오지 못했습니다"
        onRetry={() => void list.refetch()}
      />
    );
  return (
    <div data-screen-id={SCREEN} className="flex flex-col gap-2">
      <div
        data-design-id="PG-SCH-06:n-task"
        className="flex flex-wrap items-center gap-2 text-md text-text-muted"
      >
        <span
          data-design-id="PG-SCH-06:title"
          className="rounded-md border border-surface-border bg-surface-raised px-2 py-1"
        >
          <b className="text-text-strong">{list.data?.total ?? '…'}</b> 작업
        </span>
        <span className="rounded-md border border-surface-border bg-surface-raised px-2 py-1">
          <b className="text-text-strong">{rows ? none : '…'}</b> 담당 없음 — 이 쪽{' '}
          {rows?.length ?? '…'}건 가운데
        </span>
        <span
          className={cn(
            'rounded-md border border-surface-border bg-surface-raised px-2 py-1',
            gapCount > 0 && 'border-tone-warning-border',
          )}
        >
          <b className="text-text-strong">{rows ? gapCount : '…'}</b> 담당인데 편집 권한 없음
        </span>
        <span>
          칸의 R은 그 작업의 담당, !는 담당인데 이 프로젝트의 작업을 고칠 권한이 없다는 뜻입니다.
          {canAssign
            ? ' 칸을 누르면 담당으로 정하고, 담당인 칸을 누르면 해제합니다.'
            : ' 담당을 정할 권한이 없어 읽기만 합니다.'}
        </span>
      </div>
      {gaps.size ? (
        <div
          data-design-id="PG-SCH-06:t-gap"
          className="rounded-md border border-tone-warning-border bg-surface-raised p-2 text-md"
        >
          <p className="font-semibold text-text-strong">담당인데 편집 권한이 없는 구성원</p>
          <ul className="flex flex-wrap gap-x-4 gap-y-1">
            {[...gaps].map(([memberId, count]) => (
              <li key={memberId}>
                {nameOf(memberId)} — 이 쪽에서 담당 {count}건
              </li>
            ))}
          </ul>
          <p className="text-sm text-text-muted">
            담당은 권한을 주지 않습니다 — 고칠 수 있게 하려면 조직 관리의 사용자 상세에서 이
            프로젝트의 역할을 줍니다.
          </p>
        </div>
      ) : null}
      {release ? (
        <p
          role="alertdialog"
          aria-label="담당 해제 확인"
          className="flex flex-wrap items-center gap-2 rounded-md border border-surface-border bg-surface-raised p-2 text-md"
        >
          {release.wbs_no} {release.title} — {nameOf(release.assignee?.member_id ?? '')}의 담당을
          해제합니다.
          <Button variant="primary" disabled={busy} onClick={() => void assign(release, null)}>
            해제
          </Button>
          <Button disabled={busy} onClick={() => setRelease(null)}>
            취소
          </Button>
        </p>
      ) : null}
      {note ? (
        <p role="status" className="text-md text-tone-success-fg">
          {note}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-md text-tone-danger-fg">
          {error}
        </p>
      ) : null}
      <div data-design-id="PG-SCH-06:m-task" onKeyDown={move}>
        <DataTable<WorkItem>
          label="작업 책임 행렬"
          columns={wide ? matrix : cards}
          rows={rows}
          rowKey={(row) => row.id}
          emptyText="조건에 맞는 작업이 없습니다 — 작업은 보기 「표」에서 더합니다"
          paging={{
            page,
            size,
            total: list.data?.total ?? 0,
            showRange: true,
            onPage: setPage,
            sizes: PAGE_SIZES,
            onSize: (value) => {
              setSize(value);
              setPage(1);
            },
          }}
          onRowClick={(row) => onSelect(selectedId === row.id ? null : row.id)}
          selectedKey={selectedId ?? undefined}
          stack
        />
      </div>
    </div>
  );
}
