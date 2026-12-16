import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router';

import { useProjectPermissions } from '../../../shared/api/use-project-permissions';
import { Button } from '../../../shared/ui/base/button';
import { Skeleton } from '../../../shared/ui/base/skeleton';
import { StatusBadge } from '../../../shared/ui/base/status-badge';
import { ErrorState } from '../../../shared/ui/state/state-panel';
import { useRecordWriteRefresh } from '../../foundation/records';
import { useTableDetail } from '../api/data-design';
import { tablePath, type ColumnRecord } from '../model/data-design';
import { isApproved, stage, type StagedChange } from '../model/change-request';
import { canWriteDesign } from '../model/forms';
import { ChangeRequestPanel } from './change-request-panel';
import { DesignWritePanel } from './design-write';

/** 패널 안에서 연 편집 — 테이블 칸 · 컬럼 하나 */
type Editing = { kind: 'table' } | { kind: 'column'; column: ColumnRecord } | null;

/**
 * ERD 상자를 두 번 눌러 여는 테이블 편집 — 그림 옆 자리에 그 테이블의 칸(논리 · 물리 이름 · 유형 · 주제 영역 · 설명)과 컬럼을 보이고 고친다.
 * 쓰기는 테이블 상세와 같은 편집 패널 · 같은 쓰기 길이다: 초안은 바로 저장, 승인본은 「변경 요청으로 올리기」로 담아 변경 요청 한 건으로 올린다.
 * 쓰기 권한이 없으면 같은 패널을 읽기로 연다. 저장하면 같은 조회가 무효화되어 그림이 다시 그려진다.
 * Esc · 패널 밖 누름으로 닫는다(편집 중이면 Esc는 편집 패널이 먼저 받는다).
 */
export function TableEditPanel({
  projectId,
  tableId,
  onClose,
}: {
  projectId: string;
  tableId: string;
  onClose: () => void;
}) {
  const base = '/projects/' + encodeURIComponent(projectId);
  const detail = useTableDetail(tableId);
  const canWrite = canWriteDesign(useProjectPermissions(projectId).data);
  const refresh = useRecordWriteRefresh(projectId);
  const [editing, setEditing] = useState<Editing>(null);
  /** 「변경 요청으로 올리기」에서 담은 바뀜 — null이면 그 상태가 아니다 */
  const [staged, setStaged] = useState<StagedChange[] | null>(null);
  const [notice, setNotice] = useState<{ text: string; changeId?: string } | null>(null);
  const root = useRef<HTMLElement>(null);
  const busy = editing !== null || (staged?.length ?? 0) > 0;
  const close = useRef(onClose);
  close.current = onClose;
  const holding = useRef(busy);
  holding.current = busy;

  // 고르는 상자가 바뀌면 열어 둔 편집을 닫는다(다른 테이블의 편집이 남지 않게)
  useEffect(() => {
    setEditing(null);
    setStaged(null);
    setNotice(null);
  }, [tableId]);

  // 담아 둔 바뀜이 있으면 밖 누름 · Esc로 닫지 않는다 — 잃지 않게 [그만두기]로만
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || holding.current) return;
      close.current();
    };
    const onDown = (event: PointerEvent) => {
      const target = event.target;
      if (holding.current || !(target instanceof Node) || root.current?.contains(target)) return;
      close.current();
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onDown);
    };
  }, []);

  const data = detail.data;
  const table = data?.table;
  const loaded = !!table;
  // 열리고 그 테이블을 읽으면 제목으로 초점 — 상자에서 Enter 두 번으로 연 사람이 패널에서 이어 간다
  useEffect(() => {
    if (loaded) root.current?.querySelector<HTMLElement>('h2')?.focus();
  }, [loaded, tableId]);
  const frame = (title: string, body: ReactNode) => (
    <section
      ref={root}
      aria-label={title}
      className="flex flex-col gap-3 rounded-card border border-surface-border bg-surface-raised p-3 text-md"
    >
      {body}
    </section>
  );
  if (detail.isError && !data)
    return frame(
      '테이블 편집',
      <ErrorState
        error={detail.error}
        title="테이블을 불러오지 못했습니다"
        onRetry={() => void detail.refetch()}
        retrying={detail.isFetching}
      />,
    );
  if (!data || !table)
    return frame(
      '테이블 편집',
      <div aria-busy className="flex flex-col gap-2">
        <Skeleton className="h-6 w-2/3" />
        <Skeleton className="h-24 w-full" />
      </div>,
    );

  const values = table.field_values;
  const tableApproved = isApproved(table);
  const proposing = staged !== null;
  const tableName = `${table.no} ${values?.['tbl.lname'] || table.title || ''}`.trim();
  const columnName = (column: ColumnRecord) =>
    column.field_values?.['col.lname'] || column.title || column.no;
  const names = new Map<string, string>([
    [table.id, tableName],
    ...data.columns.map((column) => [column.id, `${tableName} · ${columnName(column)}`] as const),
  ]);
  const stageChange =
    (id: string, kind: StagedChange['kind'], name: string) =>
    (change: Pick<StagedChange, 'seenVer' | 'before' | 'after'>) =>
      setStaged((list) => stage(list ?? [], { id, kind, name, ...change }));
  const canPropose = canWrite && (tableApproved || data.columns.some(isApproved));
  const saved = () => {
    setEditing(null);
    setNotice({ text: '저장했습니다 — ERD에 반영됩니다.' });
  };
  const title = canWrite ? `${tableName} 편집` : tableName;

  return frame(
    title,
    <>
      <header className="flex flex-wrap items-center gap-2">
        <h2 tabIndex={-1} className="min-w-0 flex-1 text-lg font-semibold text-text-strong">
          {tableName}
        </h2>
        <StatusBadge tone={table.state === '승인' ? 'success' : 'progress'}>
          {table.state}
        </StatusBadge>
        <Button aria-label={`${title} 닫기`} onClick={onClose}>
          닫기
        </Button>
      </header>
      {notice ? (
        <p role="status" className="text-tone-success-fg">
          {notice.text}
          {notice.changeId ? (
            <>
              {' '}
              <Link
                to={`${base}/changes/${encodeURIComponent(notice.changeId)}`}
                className="text-text-link underline"
              >
                변경 요청 보기
              </Link>
            </>
          ) : null}
        </p>
      ) : null}
      {canWrite ? (
        <div className="flex flex-wrap gap-2">
          {tableApproved ? null : (
            <Button
              disabled={editing !== null || proposing}
              onClick={() => {
                setNotice(null);
                setEditing({ kind: 'table' });
              }}
            >
              고치기
            </Button>
          )}
          {canPropose && !proposing ? (
            <Button
              disabled={editing !== null}
              onClick={() => {
                setNotice(null);
                setStaged([]);
                setEditing(tableApproved ? { kind: 'table' } : null);
              }}
            >
              변경 요청으로 올리기
            </Button>
          ) : null}
        </div>
      ) : (
        <p className="text-text-muted">
          보기 권한으로 엽니다 — 고치려면 설계 쓰기 권한이 필요합니다
        </p>
      )}
      {proposing ? (
        <ChangeRequestPanel
          projectId={projectId}
          staged={staged}
          names={names}
          editTable={
            tableApproved && editing === null ? () => setEditing({ kind: 'table' }) : undefined
          }
          onSubmitted={(id) => {
            setStaged(null);
            setEditing(null);
            setNotice({
              text: '변경 요청으로 올렸습니다 — 승인되기 전에는 지금 모습 그대로입니다.',
              changeId: id,
            });
            void refresh();
          }}
          onCancel={() => {
            setStaged(null);
            setEditing(null);
          }}
        />
      ) : null}
      {editing?.kind === 'table' ? (
        <DesignWritePanel
          projectId={projectId}
          kind="table"
          recordId={table.id}
          selfId={table.id}
          title={proposing && tableApproved ? `${table.no} 변경 요청에 담기` : `${table.no} 편집`}
          propose={
            proposing && tableApproved ? stageChange(table.id, 'table', tableName) : undefined
          }
          onSaved={saved}
          onClose={() => setEditing(null)}
        />
      ) : (
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
          <dt className="text-text-muted">논리 이름</dt>
          <dd>{values?.['tbl.lname'] || table.title || ''}</dd>
          <dt className="text-text-muted">물리 이름</dt>
          <dd className="font-mono">{values?.['tbl.pname'] || '미정'}</dd>
          <dt className="text-text-muted">유형</dt>
          <dd>{values?.['tbl.type'] ?? ''}</dd>
          <dt className="text-text-muted">주제 영역</dt>
          <dd>{values?.['tbl.subject'] || '미정'}</dd>
          <dt className="text-text-muted">설명</dt>
          <dd className="whitespace-pre-wrap">{table.description || '미정 — 아직 적지 않음'}</dd>
        </dl>
      )}
      {editing?.kind === 'column' ? (
        <DesignWritePanel
          projectId={projectId}
          kind="column"
          recordId={editing.column.id}
          title={`컬럼 ${columnName(editing.column)} ${proposing && isApproved(editing.column) ? '변경 요청에 담기' : '편집'}`}
          propose={
            proposing && isApproved(editing.column)
              ? stageChange(
                  editing.column.id,
                  'column',
                  `${tableName} · ${columnName(editing.column)}`,
                )
              : undefined
          }
          onSaved={saved}
          onClose={() => setEditing(null)}
        />
      ) : null}
      <table aria-label={`${tableName}의 컬럼`} className="w-full text-left">
        <caption className="text-left font-semibold">컬럼 {data.columns.length}</caption>
        <thead>
          <tr className="text-text-muted">
            <th scope="col">논리 이름</th>
            <th scope="col">물리 이름</th>
            <th scope="col">데이터 타입</th>
            {canWrite ? <th scope="col">고치기</th> : null}
          </tr>
        </thead>
        <tbody>
          {data.columns.map((column) => {
            const locked = isApproved(column);
            return (
              <tr key={column.id} className="border-t border-surface-border">
                <td>{columnName(column)}</td>
                <td className="font-mono">{column.field_values?.['col.pname'] || '미정'}</td>
                <td className="font-mono">{column.field_values?.['col.ptype'] || '미정'}</td>
                {canWrite ? (
                  <td>
                    {locked && !proposing ? (
                      <span className="text-text-subtle">변경 요청으로</span>
                    ) : (
                      <Button
                        aria-label={`${columnName(column)} 편집`}
                        disabled={editing !== null}
                        onClick={() => {
                          setNotice(null);
                          setEditing({ kind: 'column', column });
                        }}
                      >
                        편집
                      </Button>
                    )}
                  </td>
                ) : null}
              </tr>
            );
          })}
        </tbody>
      </table>
      <Link to={tablePath(base, table.id)} className="text-text-link underline">
        테이블 상세 열기
      </Link>
    </>,
  );
}
