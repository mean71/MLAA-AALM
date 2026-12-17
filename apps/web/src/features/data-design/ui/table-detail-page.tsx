import { useState } from 'react';
import { flushSync } from 'react-dom';
import { Link, useNavigate } from 'react-router';

import { HttpError } from '../../../shared/api/http-error';
import { problemShape } from '../../../shared/api/problem-display';
import { useProjectPermissions } from '../../../shared/api/use-project-permissions';
import { useRecord } from '../../../shared/api/use-record';
import { Button } from '../../../shared/ui/base/button';
import { LinkButton } from '../../../shared/ui/base/link-button';
import { Skeleton } from '../../../shared/ui/base/skeleton';
import { StatusBadge } from '../../../shared/ui/base/status-badge';
import { DataTable } from '../../../shared/ui/data-grid/data-table';
import { ErrorState, NotFoundState } from '../../../shared/ui/state/state-panel';
import {
  RecordDetailFrame,
  RecordFieldRow,
  RecordSection,
  TrashConfirm,
  trashSummary,
  useRecordWriteRefresh,
  type TrashTarget,
} from '../../foundation/records';
import { RecordHistoryPanel } from '../../overview';
import { TraceLinksPanel } from '../../trace';
import {
  useDataDesignStale,
  useIncoming,
  useModel,
  useStoreNames,
  useTableDetail,
  useStorePhase,
} from '../api/data-design';
import {
  columnList,
  parentNeed,
  relationFrom,
  tablePath,
  tabPath,
  yesNo,
  type ColumnRecord,
  type ConstraintRecord,
  type IndexRecord,
  type RelationRecord,
} from '../model/data-design';
import { uniqueKeyMarks } from '../model/keys';
import { isApproved, stage, type StagedChange } from '../model/change-request';
import { canWriteDesign, newValues, nextOrder } from '../model/forms';
import { ChangeRequestPanel } from './change-request-panel';
import { DesignWritePanel } from './design-write';
import { LineHistory, type LineKind } from './line-history';
import { useConditionParams } from '../../../shared/ui/list-conditions/use-condition-params';
import { useEditGuard } from '../../../shared/ui/edit-guard/edit-guard';

/** 이 화면에서 연 편집 — 테이블 칸 · 컬럼 · 제약 · 인덱스 하나(새로 · 고침) */
type Editing =
  | { kind: 'table'; propose?: boolean }
  | { kind: 'column'; column?: ColumnRecord; propose?: boolean }
  | { kind: 'constraint'; record?: ConstraintRecord }
  | { kind: 'index'; record?: IndexRecord }
  | null;

const TABS = [
  { id: 'body', label: '본문' },
  { id: 'trace', label: '추적 링크' },
  { id: 'history', label: '이력' },
] as const;

const HISTORY_BUTTON = {
  column: 'PG-DSN-22-T1:b-chist',
  constraint: 'PG-DSN-22-T1:b-khist',
  index: 'PG-DSN-22-T1:b-ihist',
} as const;

/**
 * 테이블 상세 — 테이블 하나의 칸 · 컬럼 · 키 · 제약 · 관계 · 인덱스 · 쓰는 곳 보기 · 걸린 무결성 규칙을 읽고, 관계로 이어진 테이블 · 무결성 규칙 · 추적
 * 링크로 건너간다. 조회는 본문 하나(컬럼 · 관계 한 번에)와 이름 찾기 하나(테이블 · 관계 — 목록과 함께 쓰는 캐시), 걸린 규칙 하나.
 * 쓰기: 테이블 칸 편집 · 삭제, 컬럼 · 키 · 제약 · 인덱스 더하기 · 편집 · 삭제 — 공통 편집 틀의 옆 패널과 공통 휴지통 확인(그 자리 한 번). 삭제한 것은 테이블 정의서의 휴지통에서 복원한다.
 */
export function TableDetailPage({ projectId, tableId }: { projectId: string; tableId: string }) {
  const [search, setSearch] = useConditionParams();
  const base = '/projects/' + encodeURIComponent(projectId);
  const tab = TABS.find((item) => item.id === search.get('tab'))?.id ?? 'body';
  /** 이 테이블을 휴지통에 옮겼다 — 떠나는 동안 이 테이블의 조회를 다시 부르지 않는다(옮긴 기록은 「찾을 수 없음」) */
  const [gone, setGone] = useState(false);
  const detail = useTableDetail(tableId, !gone);
  const record = useRecord({ path: { record_id: tableId } }, { retry: false, enabled: !gone });
  const model = useModel(projectId);
  const storeId = detail.data?.table?.field_values?.['tbl.store'] ?? '';
  // 현행 / 목표는 저장 위치의 표시를 따른다(테이블에 적지 않음)
  const phase = useStorePhase(storeId);
  const storeName = useStoreNames(storeId ? [storeId] : []);
  const incoming = useIncoming(tableId, !gone);
  const navigate = useNavigate();
  const stale = useDataDesignStale(projectId);
  const canWrite = canWriteDesign(useProjectPermissions(projectId).data);
  const [editing, setEditing] = useState<Editing>(null);
  /** 이력을 열어 둔 줄 — 한 번에 하나 */
  const [opened, setOpened] = useState<{ kind: LineKind; id: string } | null>(null);
  const [removing, setRemoving] = useState<TrashTarget | null>(null);
  const [notice, setNotice] = useState<{
    ok: boolean;
    text: string;
    /** 올린 변경 요청 — 상세로 가는 링크 */
    changeId?: string;
  } | null>(null);
  /** 「변경 요청 편집」에서 담은 바뀜 — null이면 그 상태가 아니다 */
  const [staged, setStaged] = useState<StagedChange[] | null>(null);
  const refresh = useRecordWriteRefresh(projectId);
  const holding = (staged?.length ?? 0) > 0;
  // 담은 바뀜이 있는데 화면을 뜨면 사라진다 — 공통 틀이 다른 화면으로 가기 전에 한 번 묻는다
  const holdGuard = useEditGuard(holding);
  const names = new Map(
    (model.data?.tables ?? []).map((table) => [
      table.id,
      { no: table.no, title: table.title ?? '' },
    ]),
  );
  if (detail.isError && !detail.data) {
    if (detail.error instanceof HttpError && problemShape(detail.error) === 'not-found')
      return <NotFoundState onHome={() => window.location.assign('/')} />;
    return (
      <ErrorState
        error={detail.error}
        title="테이블을 불러오지 못했습니다"
        onRetry={() => void detail.refetch()}
        retrying={detail.isFetching}
      />
    );
  }
  const data = detail.data;
  const table = data?.table;
  if (!data || !table) {
    return (
      <div aria-busy className="flex flex-col gap-3">
        <Skeleton className="h-8 w-1/2" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }
  const values = table.field_values;
  const subject = values?.['tbl.subject'] ?? '';
  const superId = values?.['tbl.super'];
  // 규칙이 이 테이블을 가리키는 링크 — 손으로 잇는 링크 종류에 「무결성 대상」이 아직 없어 종류는 가리지 않는다
  const rules = (incoming.data?.items ?? []).filter((link) => link.record_kind === '무결성 규칙');
  const otherTable = (id: string) => {
    const found = names.get(id);
    return found ? (
      <Link to={tablePath(base, id)} className="text-text-link underline">
        <span className="font-mono">{found.no}</span> {found.title}
      </Link>
    ) : (
      <span className="text-text-muted">볼 수 없는 테이블</span>
    );
  };
  const saved = () => setEditing(null);
  const columnChoices = data.columns.map(
    (column) =>
      [column.id, column.field_values?.['col.lname'] || column.title || column.no] as const,
  );
  const tableApproved = isApproved(table);
  const approved = isApproved;
  /** 변경 요청으로 올릴 것이 있는가 — 테이블이나 그 컬럼 가운데 승인본이 있다 */
  const canPropose = canWrite && (tableApproved || data.columns.some(approved));
  const proposing = staged !== null;
  const tableName = `${table.no} ${values?.['tbl.lname'] || table.title || ''}`.trim();
  const stagedNames = new Map<string, string>([
    ...(model.data?.tables ?? []).map(
      (item) => [item.id, `${item.no} ${item.title ?? ''}`.trim()] as const,
    ),
    ...columnChoices.map(([id, name]) => [id, `${tableName} · ${name}`] as const),
  ]);
  const stageChange =
    (id: string, kind: StagedChange['kind'], name: string) =>
    (change: Pick<StagedChange, 'seenVer' | 'before' | 'after'>) =>
      setStaged((list) => stage(list ?? [], { id, kind, name, ...change }));
  const startProposing = () => {
    setRemoving(null);
    setNotice(null);
    setStaged([]);
    setEditing(tableApproved ? { kind: 'table', propose: true } : null);
  };
  const uniqueMarks = uniqueKeyMarks(data.constraints);
  const hasPrimaryKey = data.constraints.some(
    (item) => item.field_values?.['tcn.kind'] === '기본 키',
  );
  const historyId = (id: string) => `line-history-${id}`;
  /** 이력 틀의 종류 선택(주소의 history)은 줄을 열 때 「버전」으로 — 바로 앞 버전과의 차이가 먼저 보인다 */
  const showHistory = (next: { kind: LineKind; id: string } | null) => {
    const closed = opened?.id;
    flushSync(() => setOpened(next));
    const params = new URLSearchParams(search);
    if (next) params.set('history', 'versions');
    else params.delete('history');
    setSearch(params, { replace: true });
    if (!next && closed) document.getElementById(historyId(closed))?.focus();
  };
  const lineHistory = (
    kind: LineKind,
    rows: readonly { id: string }[],
    name: (id: string) => string,
  ) =>
    opened?.kind === kind && rows.some((row) => row.id === opened.id) ? (
      <LineHistory
        projectId={projectId}
        canWrite={canWrite}
        kind={kind}
        recordId={opened.id}
        name={name(opened.id)}
        columns={columnChoices}
        onClose={() => showHistory(null)}
      />
    ) : null;
  /** 줄의 [이력] · [편집] · [삭제] — 컬럼 · 제약 · 인덱스 표가 같이 쓴다. 이력은 보기 권한만으로 */
  const rowActions = (
    kind: LineKind,
    row: { id: string; no: string; version: number },
    name: string,
    /** 편집을 여는 일 — 글이면 단추 대신 그 글(승인본 컬럼은 테이블의 변경 요청으로) */
    edit: (() => void) | string,
    /** 승인본 줄 — 삭제 단추를 두지 않는다 */
    locked = false,
  ) => (
    <span className="flex gap-1 whitespace-nowrap">
      <Button
        id={historyId(row.id)}
        data-design-id={HISTORY_BUTTON[kind]}
        aria-label={`${name} 이력`}
        disabled={editing !== null}
        onClick={() => showHistory({ kind, id: row.id })}
      >
        이력
      </Button>
      {canWrite ? (
        <>
          {typeof edit === 'string' ? (
            <span className="self-center text-sm text-text-subtle">{edit}</span>
          ) : (
            <Button aria-label={`${name} 편집`} disabled={editing !== null} onClick={edit}>
              편집
            </Button>
          )}
          {/* 승인본은 지우지 않는다 — 서버가 거부하고 변경 요청에는 삭제가 없다 */}
          {locked ? null : (
            <Button
              aria-label={`${name} 삭제`}
              onClick={() => {
                setNotice(null);
                setRemoving({ id: row.id, no: row.no, title: name, version: row.version });
              }}
            >
              삭제
            </Button>
          )}
        </>
      ) : null}
    </span>
  );
  const param = (name: string, value: string | undefined) => {
    const next = new URLSearchParams(search);
    // 줄 이력을 연 채 탭을 옮기면 닫는다 — 줄 이력이 고른 종류가 테이블 이력 탭에 남지 않게
    if (name === 'tab' && opened) {
      setOpened(null);
      next.delete('history');
    }
    if (value === undefined) next.delete(name);
    else next.set(name, value);
    setSearch(next);
  };
  return (
    <RecordDetailFrame
      screenId="PG-DSN-22"
      back={{ to: tabPath(base, 'tables'), label: '테이블 정의서로' }}
      titleDesignId="PG-DSN-22:title"
      title={`${table.no} ${table.title ?? ''}`.trim()}
      titleBadge={
        <span className="flex flex-wrap gap-1">
          <span data-design-id="PG-DSN-22:status">
            <StatusBadge tone={table.state === '승인' ? 'success' : 'progress'}>
              {table.state}
            </StatusBadge>
          </span>
        </span>
      }
      actions={
        <span className="flex flex-wrap gap-2">
          {canWrite ? (
            <>
              {canPropose && !proposing ? (
                <Button
                  variant="primary"
                  data-design-id="PG-DSN-22:b-cr"
                  disabled={editing !== null}
                  onClick={startProposing}
                >
                  변경 요청으로 올리기
                </Button>
              ) : null}
              {tableApproved ? null : (
                <Button
                  data-design-id="PG-DSN-22:b-edit"
                  disabled={editing !== null}
                  onClick={() => {
                    setRemoving(null);
                    setNotice(null);
                    setEditing({ kind: 'table' });
                  }}
                >
                  편집
                </Button>
              )}
              {/* 승인본 테이블은 지우지 않는다 — 서버가 거부하고 변경 요청에는 삭제가 없다 */}
              {tableApproved ? null : (
                <Button
                  data-design-id="PG-DSN-22:b-del"
                  onClick={() => {
                    setNotice(null);
                    setRemoving({
                      id: table.id,
                      no: table.no,
                      title: table.title ?? '',
                      version: table.version,
                    });
                  }}
                >
                  삭제
                </Button>
              )}
            </>
          ) : null}
          <LinkButton
            data-design-id="PG-DSN-22:b-erd"
            to={tabPath(base, 'erd', { area: subject, focus: table.id })}
          >
            ERD에서 보기
          </LinkButton>
        </span>
      }
      meta={{
        state: table.state,
        version: table.version,
        latestVersion: table.version,
        onVersion: () => param('tab', 'history'),
        versionDesignId: 'PG-DSN-22:ver',
        approvedVersion: table.approved_version,
        at: record.data?.record_version_at,
      }}
      tabs={{
        designId: 'PG-DSN-22:tabs',
        label: '테이블 상세의 면',
        items: TABS.map((item) => ({ id: item.id, label: item.label })),
        value: tab,
        onChange: (value) => param('tab', value === 'body' ? undefined : value),
      }}
    >
      {removing ? (
        <div className="mb-3">
          <TrashConfirm
            projectId={projectId}
            targets={[removing]}
            designId={removing.id === table.id ? 'PG-DSN-22:b-del' : undefined}
            onCancel={() => setRemoving(null)}
            onDone={(results) => {
              setRemoving(null);
              const summary = trashSummary(results);
              if (removing.id === table.id && results[0]?.ok) {
                // 옮긴 테이블의 조회를 먼저 끈다 — 공통 확인이 곧바로 다시 읽기를 부르므로 그리기를 기다리지 않고 지금 반영한다.
                // 같은 범위는 낡음만 표시하고 정의서로 간다(옮겨 간 화면이 열리며 새로 읽는다)
                flushSync(() => setGone(true));
                void stale();
                // 테이블을 옮겼으니 담아 둔 바뀜은 갈 곳이 없다 — 정의서로 묻지 않고 간다
                holdGuard.release();
                void navigate(tabPath(base, 'tables'));
                return;
              }
              setNotice(
                summary.failed
                  ? { ok: false, text: summary.failed }
                  : { ok: true, text: summary.done ?? '' },
              );
            }}
          />
        </div>
      ) : null}
      {notice ? (
        <p
          role={notice.ok ? 'status' : 'alert'}
          className={'mb-3 ' + (notice.ok ? 'text-tone-success-fg' : 'text-tone-danger-fg')}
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
      {proposing ? (
        <ChangeRequestPanel
          projectId={projectId}
          staged={staged}
          names={stagedNames}
          editTable={
            tableApproved && editing === null
              ? () => setEditing({ kind: 'table', propose: true })
              : undefined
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
        <div className="mb-4">
          <DesignWritePanel
            projectId={projectId}
            kind="table"
            recordId={table.id}
            selfId={table.id}
            title={editing.propose ? `${table.no} 변경 요청에 담기` : `${table.no} 편집`}
            propose={editing.propose ? stageChange(table.id, 'table', tableName) : undefined}
            onSaved={saved}
            onClose={() => setEditing(null)}
          />
        </div>
      ) : null}
      {tab === 'body' ? (
        <div className="grid gap-4 desktop:grid-cols-12">
          <div className="min-w-0 desktop:col-span-8">
            <RecordSection title="설명">
              <p data-design-id="PG-DSN-22-T1:f-desc" className="text-lg whitespace-pre-wrap">
                {table.description || '미정 — 아직 적지 않음'}
              </p>
            </RecordSection>
          </div>
          <div className="min-w-0 desktop:col-span-4">
            <RecordSection title="개요">
              <dl>
                <RecordFieldRow
                  designId="PG-DSN-22-T1:f-lname"
                  label="논리 이름"
                  value={values?.['tbl.lname'] ?? ''}
                />
                <RecordFieldRow
                  designId="PG-DSN-22-T1:f-pname"
                  label="물리 이름"
                  value={values?.['tbl.pname'] || '미정'}
                />
                <RecordFieldRow
                  designId="PG-DSN-22-T1:f-type"
                  label="유형"
                  value={values?.['tbl.type'] ?? ''}
                />
                <RecordFieldRow
                  designId="PG-DSN-22-T1:f-subj"
                  label="주제 영역"
                  value={subject || '미정'}
                />
                <div className="flex gap-3 py-1 text-lg" data-design-id="PG-DSN-22-T1:f-super">
                  <dt className="w-24 shrink-0 text-text-muted">상위 유형</dt>
                  <dd className="min-w-0">{superId ? otherTable(superId) : '해당 없음'}</dd>
                </div>
                <RecordFieldRow
                  designId="PG-DSN-22-T1:f-show"
                  label="표시"
                  value={values?.['tbl.view'] ?? ''}
                />
                <RecordFieldRow
                  designId="PG-DSN-22-T1:f-store"
                  label="저장 위치"
                  value={values?.['tbl.store'] ? storeName(values['tbl.store']) : '미정'}
                />
                <RecordFieldRow
                  designId="PG-DSN-22-T1:f-schema"
                  label="스키마"
                  value={values?.['tbl.schema'] || '미정'}
                />
                <RecordFieldRow
                  designId="PG-DSN-22-T1:d-model"
                  label="현행 / 목표"
                  value={phase ?? '…'}
                />
                <RecordFieldRow
                  designId="PG-DSN-22-T1:f-rows"
                  label="예상 건수"
                  value={values?.['tbl.rows'] === undefined ? '미정' : String(values['tbl.rows'])}
                />
                <RecordFieldRow
                  designId="PG-DSN-22-T1:d-owner"
                  label="소유 모듈"
                  value="미정 — 테이블 작업이 실리면 계산"
                />
                <div className="flex gap-3 py-1 text-lg" data-design-id="PG-DSN-22-T1:d-src">
                  <dt className="w-24 shrink-0 text-text-muted">출처</dt>
                  <dd className="min-w-0">
                    <Link to="?tab=history" className="text-text-link underline">
                      이력에서 보기
                    </Link>
                  </dd>
                </div>
                <div className="flex gap-3 py-1 text-lg" data-design-id="PG-DSN-22-T1:f-req">
                  <dt className="w-24 shrink-0 text-text-muted">관련 요구</dt>
                  <dd className="min-w-0">
                    <Link to="?tab=trace" className="text-text-link underline">
                      추적 링크에서 보기
                    </Link>
                  </dd>
                </div>
                <div className="flex gap-3 py-1 text-lg" data-design-id="PG-DSN-22-T1:f-dec">
                  <dt className="w-24 shrink-0 text-text-muted">근거 결정</dt>
                  <dd className="min-w-0">
                    <Link to="?tab=trace" className="text-text-link underline">
                      추적 링크에서 보기
                    </Link>
                  </dd>
                </div>
              </dl>
            </RecordSection>
          </div>
          <div className="min-w-0 desktop:col-span-12">
            <RecordSection title={`컬럼 ${data.columns.length}`}>
              {canWrite ? (
                <div className="mb-2">
                  <Button
                    data-design-id="PG-DSN-22-T1:b-cadd"
                    disabled={editing !== null}
                    onClick={() => setEditing({ kind: 'column' })}
                  >
                    컬럼 더하기
                  </Button>
                </div>
              ) : null}
              {editing?.kind === 'column' ? (
                <div className="mb-3" data-design-id="PG-DSN-22-T1:f-col">
                  <DesignWritePanel
                    projectId={projectId}
                    kind="column"
                    recordId={editing.column?.id}
                    title={
                      editing.column
                        ? `컬럼 ${editing.column.field_values?.['col.lname'] ?? ''} ${editing.propose ? '변경 요청에 담기' : '편집'}`
                        : '컬럼 더하기'
                    }
                    propose={
                      editing.propose && editing.column
                        ? stageChange(
                            editing.column.id,
                            'column',
                            `${tableName} · ${editing.column.field_values?.['col.lname'] ?? editing.column.no}`,
                          )
                        : undefined
                    }
                    initialValues={newValues('column', {
                      'col.table': table.id,
                      'col.order': nextOrder(data.columns),
                    })}
                    onSaved={saved}
                    onClose={() => setEditing(null)}
                  />
                </div>
              ) : null}
              <div data-design-id="PG-DSN-22-T1:t-col">
                <DataTable<ColumnRecord>
                  label="컬럼 표"
                  rows={data.columns}
                  rowKey={(row) => row.id}
                  emptyText="컬럼이 없습니다"
                  stack
                  columns={[
                    {
                      key: 'order',
                      header: '순서',
                      className: 'text-right font-mono',
                      cell: (row) => String(row.field_values?.['col.order'] ?? ''),
                    },
                    {
                      key: 'lname',
                      header: '논리 이름',
                      className: 'font-semibold whitespace-nowrap text-text-strong',
                      cell: (row) => row.field_values?.['col.lname'] ?? '',
                    },
                    {
                      key: 'pname',
                      header: '물리 이름',
                      className: 'font-mono whitespace-nowrap',
                      cell: (row) =>
                        row.field_values?.['col.pname'] || (
                          <span className="text-text-muted">미정</span>
                        ),
                    },
                    {
                      key: 'domain',
                      header: '논리 자료형(도메인)',
                      cell: (row) => row.field_values?.['col.ldomain'] || '미정',
                    },
                    {
                      key: 'type',
                      header: '물리 데이터 타입',
                      className: 'font-mono whitespace-nowrap',
                      cell: (row) =>
                        row.field_values?.['col.ptype'] || (
                          <span className="text-text-muted">미정</span>
                        ),
                    },
                    {
                      key: 'notnull',
                      header: '필수(NOT NULL)',
                      cell: (row) => yesNo(row.field_values?.['col.notnull']),
                    },
                    {
                      key: 'ak',
                      header: '유일(AK)',
                      className: 'font-mono whitespace-nowrap',
                      // 키 · 제약의 유일 키 줄에서 계산 — 들지 않으면 비움
                      cell: (row) => uniqueMarks.get(row.id) ?? '',
                    },
                    {
                      key: 'pii',
                      header: '개인정보',
                      className: 'whitespace-nowrap',
                      cell: (row) =>
                        row.field_values?.['col.pii'] ? (
                          <StatusBadge tone="warning">개인정보</StatusBadge>
                        ) : (
                          '아니오'
                        ),
                    },
                    {
                      key: 'enc',
                      header: '암호화',
                      className: 'whitespace-nowrap',
                      cell: (row) => yesNo(row.field_values?.['col.enc']),
                    },
                    {
                      key: 'desc',
                      header: '설명',
                      className: 'min-w-48',
                      cell: (row) => row.description ?? '',
                    },
                    {
                      key: 'act',
                      header: canWrite ? '고치기' : '이력',
                      className: 'whitespace-nowrap',
                      cell: (row: ColumnRecord) =>
                        rowActions(
                          'column',
                          row,
                          row.field_values?.['col.lname'] ?? '',
                          !approved(row)
                            ? () => setEditing({ kind: 'column', column: row })
                            : proposing
                              ? () => setEditing({ kind: 'column', column: row, propose: true })
                              : '테이블의 변경 요청으로 고칩니다',
                          approved(row),
                        ),
                    },
                  ]}
                />
              </div>
              {lineHistory(
                'column',
                data.columns,
                (id) =>
                  data.columns.find((row) => row.id === id)?.field_values?.['col.lname'] ?? '',
              )}
            </RecordSection>
          </div>
          <div className="min-w-0 desktop:col-span-12">
            <RecordSection title={`키 · 제약 ${data.constraints.length}`}>
              {canWrite ? (
                <div className="mb-2">
                  <Button
                    data-design-id="PG-DSN-22-T1:b-kadd"
                    disabled={editing !== null}
                    onClick={() => setEditing({ kind: 'constraint' })}
                  >
                    제약 더하기
                  </Button>
                </div>
              ) : null}
              {editing?.kind === 'constraint' ? (
                <div className="mb-3">
                  <DesignWritePanel
                    projectId={projectId}
                    kind="constraint"
                    recordId={editing.record?.id}
                    title={editing.record ? `${editing.record.no} 편집` : '제약 더하기'}
                    initialValues={newValues('constraint', {
                      'tcn.table': table.id,
                      'tcn.kind': hasPrimaryKey ? '유일 키' : '기본 키',
                    })}
                    columns={columnChoices}
                    onSaved={saved}
                    onClose={() => setEditing(null)}
                  />
                </div>
              ) : null}
              <div data-design-id="PG-DSN-22-T1:t-key">
                <DataTable<ConstraintRecord>
                  label="키 · 제약"
                  rows={data.constraints}
                  rowKey={(row) => row.id}
                  emptyText="키 · 제약이 없습니다 — 기본 키 없음"
                  stack
                  columns={[
                    {
                      key: 'kind',
                      header: '종류',
                      cell: (row) => row.field_values?.['tcn.kind'] ?? '',
                    },
                    {
                      key: 'name',
                      header: '제약 이름',
                      className: 'font-mono',
                      cell: (row) => row.field_values?.['tcn.pname'] || row.title || '',
                    },
                    {
                      key: 'columns',
                      header: '컬럼과 순서',
                      cell: (row) =>
                        columnList(
                          (row.field_values?.tcnc_lines ?? []).map((line) => line['tcc.col']),
                          data.columns,
                        ),
                    },
                    {
                      key: 'expr',
                      header: '식',
                      className: 'font-mono',
                      cell: (row) => row.field_values?.['tcn.expr'] ?? '',
                    },
                    {
                      key: 'act',
                      header: canWrite ? '고치기' : '이력',
                      cell: (row: ConstraintRecord) =>
                        rowActions('constraint', row, row.title ?? row.no, () =>
                          setEditing({ kind: 'constraint', record: row }),
                        ),
                    },
                  ]}
                />
              </div>
              {lineHistory(
                'constraint',
                data.constraints,
                (id) => data.constraints.find((row) => row.id === id)?.title ?? '',
              )}
            </RecordSection>
          </div>
          <div className="min-w-0 desktop:col-span-12">
            <RecordSection title={`인덱스 ${data.indexes.length}`}>
              {canWrite ? (
                <div className="mb-2">
                  <Button
                    data-design-id="PG-DSN-22-T1:b-iadd"
                    disabled={editing !== null}
                    onClick={() => setEditing({ kind: 'index' })}
                  >
                    인덱스 더하기
                  </Button>
                </div>
              ) : null}
              {editing?.kind === 'index' ? (
                <div className="mb-3">
                  <DesignWritePanel
                    projectId={projectId}
                    kind="index"
                    recordId={editing.record?.id}
                    title={editing.record ? `${editing.record.no} 편집` : '인덱스 더하기'}
                    initialValues={newValues('index', { 'idx.table': table.id })}
                    columns={columnChoices}
                    onSaved={saved}
                    onClose={() => setEditing(null)}
                  />
                </div>
              ) : null}
              <div data-design-id="PG-DSN-22-T1:t-idx">
                <DataTable<IndexRecord>
                  label="인덱스"
                  rows={data.indexes}
                  rowKey={(row) => row.id}
                  emptyText="인덱스가 없습니다"
                  stack
                  columns={[
                    {
                      key: 'name',
                      header: '이름',
                      className: 'font-mono',
                      cell: (row) => row.title ?? '',
                    },
                    {
                      key: 'columns',
                      header: '컬럼과 순서',
                      cell: (row) =>
                        columnList(
                          (row.field_values?.idxc_lines ?? []).map((line) => line['idc.col']),
                          data.columns,
                        ),
                    },
                    {
                      key: 'unique',
                      header: '유일',
                      cell: (row) => yesNo(row.field_values?.['idx.unique']),
                    },
                    {
                      key: 'purpose',
                      header: '목적',
                      cell: (row) => row.field_values?.['idx.purpose'] ?? '미정',
                    },
                    {
                      key: 'why',
                      header: '둔 까닭',
                      className: 'min-w-48 whitespace-pre-wrap',
                      cell: (row) =>
                        row.field_values?.['idx.queries'] || (
                          <span className="text-text-muted">미정</span>
                        ),
                    },
                    {
                      key: 'act',
                      header: canWrite ? '고치기' : '이력',
                      cell: (row: IndexRecord) =>
                        rowActions('index', row, row.title ?? row.no, () =>
                          setEditing({ kind: 'index', record: row }),
                        ),
                    },
                  ]}
                />
              </div>
              {lineHistory(
                'index',
                data.indexes,
                (id) => data.indexes.find((row) => row.id === id)?.title ?? '',
              )}
            </RecordSection>
          </div>
          <div className="min-w-0 desktop:col-span-7">
            <RecordSection title={`이 테이블의 관계 ${data.relations.length}`}>
              <div data-design-id="PG-DSN-22-T1:t-rel">
                <DataTable<RelationRecord>
                  label="이 테이블의 관계"
                  rows={data.relations}
                  rowKey={(row) => row.id}
                  emptyText="관계가 없습니다 — 홀로 선 테이블"
                  stack
                  columns={[
                    {
                      key: 'name',
                      header: '관계 이름',
                      className: 'min-w-40',
                      cell: (row) => row.title ?? '',
                    },
                    {
                      key: 'other',
                      header: '상대 테이블',
                      cell: (row) => otherTable(relationFrom(row, table.id).other),
                    },
                    {
                      key: 'role',
                      header: '이 테이블은 부모 / 자식',
                      cell: (row) => relationFrom(row, table.id).role,
                    },
                    {
                      key: 'card',
                      header: '카디널리티',
                      className: 'font-mono',
                      cell: (row) => row.field_values?.['trl.card'] ?? '',
                    },
                    {
                      key: 'opt',
                      header: '선택성(부모 쪽)',
                      cell: (row) => parentNeed(row.field_values),
                    },
                    {
                      key: 'ident',
                      header: '식별 여부',
                      cell: (row) => (row.field_values?.['trl.ident'] ? '식별' : '비식별'),
                    },
                    {
                      key: 'go',
                      header: '줄 동작',
                      cell: (row) => (
                        <Link
                          to={tabPath(base, 'erd', {
                            area: subject,
                            sel: relationFrom(row, table.id).other,
                          })}
                          aria-label={`관계 모델에서 보기 — ${row.title ?? ''}`}
                          className="text-text-link underline"
                        >
                          관계 모델에서 보기
                        </Link>
                      ),
                    },
                  ]}
                />
              </div>
            </RecordSection>
          </div>
          <div className="min-w-0 desktop:col-span-5">
            <RecordSection title={`걸린 무결성 규칙 ${incoming.data ? rules.length : ''}`}>
              <div data-design-id="PG-DSN-22-T1:d-intr">
                {incoming.data ? (
                  rules.length ? (
                    <p className="text-md">
                      이 테이블을 대상으로 한 규칙 {rules.length}개 —{' '}
                      <Link to="?tab=trace" className="text-text-link underline">
                        추적 링크에서 하나씩 열기
                      </Link>
                    </p>
                  ) : (
                    <p className="text-md text-text-muted">걸린 규칙 없음</p>
                  )
                ) : (
                  <p role="status" className="text-md text-text-muted">
                    세는 중…
                  </p>
                )}
              </div>
            </RecordSection>
          </div>
          <div className="min-w-0 desktop:col-span-12">
            <RecordSection title={`쓰는 곳 보기 ${data.referrers.length}`}>
              <div data-design-id="PG-DSN-22-T1:t-use">
                <DataTable
                  label="쓰는 곳 보기"
                  rows={data.referrers}
                  rowKey={(row) => `${row.column_id}:${row.from_id}:${row.from_field ?? ''}`}
                  emptyText="이 테이블의 컬럼을 쓰는 곳이 아직 이어지지 않았습니다"
                  columns={[
                    {
                      key: 'column',
                      header: '컬럼',
                      cell: (row) =>
                        data.columns.find((column) => column.id === row.column_id)?.field_values?.[
                          'col.lname'
                        ] ?? '',
                    },
                    { key: 'kind', header: '쓰는 곳의 종류', cell: (row) => row.from_kind ?? '' },
                    {
                      key: 'no',
                      header: '번호와 이름',
                      cell: (row) => `${row.from_no ?? ''} ${row.from_title ?? ''}`,
                    },
                    {
                      key: 'ver',
                      header: '가리킬 때의 버전',
                      cell: (row) => (row.to_version ? `버전 ${row.to_version}` : '미정'),
                    },
                  ]}
                />
              </div>
            </RecordSection>
          </div>
        </div>
      ) : tab === 'trace' ? (
        <TraceLinksPanel
          key={tableId}
          projectId={projectId}
          recordId={tableId}
          designIds={{ up: 'PG-DSN-22-T2:t-up', down: 'PG-DSN-22-T2:t-down' }}
        />
      ) : (
        <RecordHistoryPanel
          canWrite={canWrite}
          key={tableId}
          projectId={projectId}
          recordId={tableId}
          kind="테이블"
          designIds={{
            kind: 'PG-DSN-22-T3:kind',
            open: 'PG-DSN-22-T3:t-open',
            stem: 'PG-DSN-22-T3:t-stem',
            compare: 'PG-DSN-22-T3:d-cmp',
            diff: 'PG-DSN-22-T3:n-diff',
            changes: 'PG-DSN-22-T3:t-cr',
            rechecks: 'PG-DSN-22-T3:t-rf',
            audit: 'PG-DSN-22-T3:t-aud',
            toAudit: 'PG-DSN-22-T3:b-aud',
          }}
        />
      )}
    </RecordDetailFrame>
  );
}
