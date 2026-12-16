import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router';

import { useProjectPermissions } from '../../../shared/api/use-project-permissions';
import { Button } from '../../../shared/ui/base/button';
import { Skeleton } from '../../../shared/ui/base/skeleton';
import { StatusBadge } from '../../../shared/ui/base/status-badge';
import { ErrorState } from '../../../shared/ui/state/state-panel';
import {
  TrashConfirm,
  trashSummary,
  useRecordWriteRefresh,
  type TrashTarget,
} from '../../foundation/records';
import { useTableDetail } from '../api/data-design';
import { tablePath, type ColumnRecord } from '../model/data-design';
import { isApproved, stage, type StagedChange } from '../model/change-request';
import { canWriteDesign, newValues, nextOrder } from '../model/forms';
import { ChangeRequestPanel } from './change-request-panel';
import { DesignWritePanel } from './design-write';
import { KeyMark } from './key-mark';

/** 패널 안에서 연 편집 — 테이블 칸 · 컬럼 하나 · 새 컬럼 */
type Editing =
  { kind: 'table' } | { kind: 'column'; column: ColumnRecord } | { kind: 'new-column' } | null;

/**
 * ERD 상자를 두 번 눌러 여는 테이블 카드 — 그림 옆 자리에 그 테이블의 머리(논리 이름 · 물리 이름 · 유형 · 주제 영역 · 설명)와 컬럼 표를 보이고,
 * [편집]을 켜면 고친다. 쓰기는 테이블 상세와 같은 편집 패널 · 같은 쓰기 길이다: 초안은 바로 저장 · [＋ 컬럼] · 컬럼 지우기(휴지통),
 * 승인본은 [변경 요청으로 올리기]로 바뀜을 담아 변경 요청 한 건으로 올린다(승인본은 지우지 않는다).
 * 쓰기 권한이 없으면 같은 카드를 읽기로 연다. 저장하면 같은 조회가 무효화되어 그림이 다시 그려진다.
 * Esc · 카드 밖 누름으로 닫는다 — 열린 편집 · 담아 둔 바뀜 · 지우기 확인이 있으면 닫지 않는다.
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
  /** [편집]을 켰는가 */
  const [on, setOn] = useState(false);
  const [editing, setEditing] = useState<Editing>(null);
  /** 「변경 요청으로 올리기」에서 담은 바뀜 — null이면 그 상태가 아니다 */
  const [staged, setStaged] = useState<StagedChange[] | null>(null);
  const [removing, setRemoving] = useState<TrashTarget | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string; changeId?: string } | null>(
    null,
  );
  const root = useRef<HTMLElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  const holding = useRef(false);
  holding.current = editing !== null || removing !== null || (staged?.length ?? 0) > 0;

  // 고르는 상자가 바뀌면 열어 둔 편집을 닫는다(다른 테이블의 편집이 남지 않게)
  useEffect(() => {
    setOn(false);
    setEditing(null);
    setStaged(null);
    setRemoving(null);
    setNotice(null);
  }, [tableId]);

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
  // 열리고 그 테이블을 읽으면 제목으로 초점 — 상자에서 Enter 두 번으로 연 사람이 카드에서 이어 간다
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
      '테이블 카드',
      <ErrorState
        error={detail.error}
        title="테이블을 불러오지 못했습니다"
        onRetry={() => void detail.refetch()}
        retrying={detail.isFetching}
      />,
    );
  if (!data || !table)
    return frame(
      '테이블 카드',
      <div aria-busy className="flex flex-col gap-2">
        <Skeleton className="h-6 w-2/3" />
        <Skeleton className="h-24 w-full" />
      </div>,
    );

  const values = table.field_values;
  const tableApproved = isApproved(table);
  const proposing = staged !== null;
  const logical = values?.['tbl.lname'] || table.title || table.no;
  const tableName = `${table.no} ${logical}`.trim();
  const columnName = (column: ColumnRecord) =>
    column.field_values?.['col.lname'] || column.title || column.no;
  const names = new Map<string, string>([
    [table.id, tableName],
    ...data.columns.map((column) => [column.id, `${tableName} · ${columnName(column)}`] as const),
  ]);
  // 기본 키 컬럼 — 그 테이블의 「기본 키」 제약 줄
  const primary = new Set(
    data.constraints
      .filter((item) => item.field_values?.['tcn.kind'] === '기본 키')
      .flatMap((item) =>
        ((item.field_values?.tcnc_lines ?? []) as { 'tcc.col'?: string }[]).map(
          (line) => line['tcc.col'] ?? '',
        ),
      ),
  );
  const stageChange =
    (id: string, kind: StagedChange['kind'], name: string) =>
    (change: Pick<StagedChange, 'seenVer' | 'before' | 'after'>) =>
      setStaged((list) => stage(list ?? [], { id, kind, name, ...change }));
  const canPropose = tableApproved || data.columns.some(isApproved);
  const saved = () => {
    setEditing(null);
    setNotice({ ok: true, text: '저장했습니다 — ERD에 반영됩니다.' });
  };
  const toggle = () => {
    setEditing(null);
    setRemoving(null);
    setStaged(null);
    setNotice(null);
    setOn((value) => !value);
  };
  const editable = canWrite && on;

  return frame(
    `${tableName} 테이블 카드`,
    <>
      <header className="flex flex-wrap items-center gap-2">
        <h2 tabIndex={-1} className="min-w-0 flex-1 text-lg">
          <b className="text-text-strong">{logical}</b>{' '}
          <code className="font-mono text-text-muted">
            {values?.['tbl.pname'] || '물리 이름 미정'}
          </code>
        </h2>
        <StatusBadge tone={table.state === '승인' ? 'success' : 'progress'}>
          {table.state}
        </StatusBadge>
        {canWrite ? (
          <Button aria-pressed={on} onClick={toggle}>
            편집
          </Button>
        ) : null}
        <Button aria-label={`${tableName} 테이블 카드 닫기`} onClick={onClose}>
          닫기
        </Button>
      </header>
      <p className="text-text-muted">
        {table.no} · 유형 {values?.['tbl.type'] ?? '미정'} · 주제 영역{' '}
        {values?.['tbl.subject'] || '미정'}
      </p>
      {canWrite ? null : (
        <p className="text-text-muted">
          보기 권한으로 엽니다 — 고치려면 설계 쓰기 권한이 필요합니다
        </p>
      )}
      {notice ? (
        <p
          role={notice.ok ? 'status' : 'alert'}
          className={notice.ok ? 'text-tone-success-fg' : 'text-tone-danger-fg'}
        >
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
      {editable ? (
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
      ) : null}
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
              ok: true,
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
        <p className="whitespace-pre-wrap">{table.description || '설명 미정 — 아직 적지 않음'}</p>
      )}
      <h3 className="flex flex-wrap items-center gap-2 font-semibold text-text-strong">
        컬럼 {data.columns.length}
        {editable && !proposing ? (
          <Button
            disabled={editing !== null}
            onClick={() => {
              setNotice(null);
              setEditing({ kind: 'new-column' });
            }}
          >
            ＋ 컬럼
          </Button>
        ) : null}
      </h3>
      {editing?.kind === 'new-column' ? (
        <DesignWritePanel
          projectId={projectId}
          kind="column"
          title="컬럼 더하기"
          initialValues={newValues('column', {
            'col.table': table.id,
            'col.order': nextOrder(data.columns),
          })}
          onSaved={saved}
          onClose={() => setEditing(null)}
        />
      ) : null}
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
      {removing ? (
        <TrashConfirm
          projectId={projectId}
          targets={[removing]}
          onCancel={() => setRemoving(null)}
          onDone={(results) => {
            setRemoving(null);
            const summary = trashSummary(results);
            setNotice(
              summary.failed
                ? { ok: false, text: summary.failed }
                : { ok: true, text: summary.done ?? '' },
            );
          }}
        />
      ) : null}
      <div className="overflow-x-auto">
        {/* 옆 자리가 좁아도 칸 글을 꺾지 않는다 — 표가 카드 안에서 가로로 구른다 */}
        <table
          aria-label={`${tableName}의 컬럼`}
          className="w-full text-left whitespace-nowrap [&_td]:pr-3 [&_th]:pr-3"
        >
          <thead>
            <tr className="text-text-muted">
              <th scope="col">#</th>
              <th scope="col">키</th>
              <th scope="col">컬럼</th>
              <th scope="col">논리 이름</th>
              <th scope="col">타입</th>
              <th scope="col">NULL</th>
              <th scope="col">기본값</th>
              <th scope="col">도메인</th>
              <th scope="col">개인정보</th>
              {editable ? <th scope="col">고치기</th> : null}
            </tr>
          </thead>
          <tbody>
            {data.columns.map((column, index) => {
              const v = column.field_values;
              const locked = isApproved(column);
              const name = columnName(column);
              return (
                <tr key={column.id} className="border-t border-surface-border">
                  <td className="font-mono text-text-muted">{index + 1}</td>
                  <td>
                    <KeyMark
                      role={
                        primary.has(column.id) && v?.['col.fk']
                          ? 'PK+FK'
                          : primary.has(column.id)
                            ? 'PK'
                            : v?.['col.fk']
                              ? 'FK'
                              : ''
                      }
                    />
                  </td>
                  <td className="font-mono">
                    {v?.['col.pname'] || <span className="text-text-muted">미정</span>}
                  </td>
                  <td>{name}</td>
                  <td className="font-mono">
                    {v?.['col.ptype'] || <span className="text-text-muted">미정</span>}
                  </td>
                  <td>
                    {v?.['col.notnull'] ? (
                      <b>NOT NULL</b>
                    ) : (
                      <span className="text-text-muted">NULL</span>
                    )}
                  </td>
                  <td className="font-mono">{v?.['col.default'] ?? ''}</td>
                  <td>{v?.['col.ldomain'] ?? ''}</td>
                  <td>{v?.['col.pii'] ? '예' : ''}</td>
                  {editable ? (
                    <td>
                      {locked && !proposing ? (
                        <span className="text-text-subtle">변경 요청으로</span>
                      ) : (
                        <span className="flex gap-1">
                          <Button
                            aria-label={`${name} 편집`}
                            disabled={editing !== null || removing !== null}
                            onClick={() => {
                              setNotice(null);
                              setEditing({ kind: 'column', column });
                            }}
                          >
                            편집
                          </Button>
                          {locked ? null : (
                            <Button
                              aria-label={`${name} 지우기`}
                              title="이 컬럼 지우기"
                              disabled={editing !== null || removing !== null || proposing}
                              onClick={() => {
                                setNotice(null);
                                setRemoving({
                                  id: column.id,
                                  no: column.no,
                                  title: name,
                                  version: column.version,
                                });
                              }}
                            >
                              지우기
                            </Button>
                          )}
                        </span>
                      )}
                    </td>
                  ) : null}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <Link to={tablePath(base, table.id)} className="text-text-link underline">
        테이블 상세 열기
      </Link>
    </>,
  );
}
