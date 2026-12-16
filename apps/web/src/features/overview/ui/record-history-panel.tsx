import { useQ } from '../../../shared/api/queries.generated';

import { useState } from 'react';
import { Link } from 'react-router';

import type {
  GetProjectsProjectIdChangeRequestsResponse,
  GetRecordsRecordIdVersionsResponse,
} from '../../../shared/api/generated/types.gen';
import { actionLabel, useActionNames } from '../../../shared/api/use-action-names';
import { personLabel, useProjectPeople } from '../../../shared/api/use-project-people';
import { t } from '../../../shared/i18n/t';
import { StatusBadge } from '../../../shared/ui/base/status-badge';
import { Tabs } from '../../../shared/ui/base/tabs';
import { DataTable } from '../../../shared/ui/data-grid/data-table';
import { ErrorState } from '../../../shared/ui/state/state-panel';
import { changeFieldName, RecheckTable, useRechecks, VersionCompare } from '../../change';
import { RecordVersionDiff, type KindScreen } from '../../foundation/records';
import { AuditPanel, type AuditRow, type AuditTarget } from './audit-panel';
import { RevertControl, revertTarget, type RevertResult } from './revert-control';
import { useRecord } from '../../../shared/api/use-record';
import { formatWhen } from '../../../shared/lib/when';
import { useConditionParams } from '../../../shared/ui/list-conditions/use-condition-params';

type Kind = 'all' | 'versions' | 'changes' | 'rechecks' | 'audit';
type Version = NonNullable<GetRecordsRecordIdVersionsResponse['items']>[number];
type Change = NonNullable<GetProjectsProjectIdChangeRequestsResponse['items']>[number];
const KINDS: readonly Kind[] = ['all', 'versions', 'changes', 'rechecks', 'audit'];
/** 「모두」에 엮는 종류마다의 최근 줄 수 */
const STEM = 50;

function when(value: string | undefined): string {
  return value ? formatWhen(value) : t('audit.none');
}

/** 줄기의 한 줄 — 버전 · 변경 요청 · 감사를 때의 순서로 엮는다 */
interface StemRow {
  key: string;
  at: string;
  kind: string;
  mark: string;
  who?: string;
  what: string;
  where: string;
  approved: boolean;
  changeId?: string;
}

function stem(
  versions: readonly Version[],
  changes: readonly Change[],
  audits: readonly AuditRow[],
  actionNames: ReadonlyMap<string, string>,
): StemRow[] {
  return [
    ...versions.map((item) => ({
      key: 'v' + item.ver,
      at: item.record_version_at ?? '',
      kind: t('history.versions'),
      mark: t('history.ver', { ver: item.ver ?? '' }),
      who: item.acc_id,
      what: item.proposal_id ? t('history.fromChange') : t('history.direct'),
      where: item.origin ?? t('audit.none'),
      approved: item.approved === true,
      changeId: item.proposal_id,
    })),
    ...changes.map((item) => ({
      key: 'c' + item.id,
      at: item.at ?? '',
      kind: t('history.changes'),
      mark: item.status ?? '',
      who: item.acc_id,
      what: item.reason || t('chg.cmp.empty'),
      where: t('history.changes'),
      approved: false,
      changeId: item.id,
    })),
    ...audits.map((item) => ({
      key: 'a' + item.key,
      at: item.at ?? '',
      kind: t('history.audit'),
      mark: item.decision ?? '',
      who: item.acc_id,
      what: actionLabel(actionNames, item.action_id, t('audit.none')),
      where: item.origin ?? t('audit.none'),
      approved: false,
    })),
  ].sort((a, b) => b.at.localeCompare(a.at));
}

/**
 * 기록 이력(공통 틀) — 종류 탭(모두 · 버전 · 변경 요청 · 재확인 · 감사), 지금 열린 변경 요청 · 재확인, 줄기.
 * 변경 요청은 이 기록을 대상으로 한 것만 서버 조건으로 읽는다.
 * 재확인은 이 기록이 원인이거나 영향받은 것 — 만든 때가 응답에 없어 줄기에는 엮지 않는다.
 * 버전 보기에서 두 버전을 견주고, 요구는 지난 버전을 읽기 전용으로 연다.
 */
export function RecordHistoryPanel({
  recordId,
  kind,
  projectId,
  designIds,
  screen,
  canWrite = false,
}: {
  recordId: string;
  projectId?: string;
  /** 이 기록을 쓸 수 있는가 — 참이면 지난 버전 비교에 [이 버전으로 되돌리기]가 보인다 */
  canWrite?: boolean;
  kind: AuditTarget['target_kind'];
  /**
   * 종류 화면 정의 — 주면 버전 비교를 칸마다 두 값 나란히(바뀐 것만 · 이전/다음 바뀐 곳 · 줄 더함/뺌/바뀜)로 보인다.
   * 주지 않으면 서버가 계산한 차이 표
   */
  screen?: KindScreen;
  /** 쓰는 화면의 설계 항목 ID — 종류 칩 · 지금 열린 것 · 줄기 · 비교 · 바뀐 것 수 · 변경 요청 · 재확인 · 감사 */
  designIds?: {
    kind?: string;
    open?: string;
    stem?: string;
    compare?: string;
    diff?: string;
    only?: string;
    prev?: string;
    next?: string;
    changes?: string;
    rechecks?: string;
    audit?: string;
    toAudit?: string;
  };
}) {
  const [search, setSearch] = useConditionParams();
  const asked = search.get('history') as Kind | null;
  const current: Kind = asked && KINDS.includes(asked) ? asked : 'all';
  const [page, setPage] = useState(1);
  const names = useProjectPeople(projectId);
  const actionNames = useActionNames();
  const record = useRecord({ path: { record_id: recordId } }, { retry: false });
  const versions = useQ(
    'Q-0023-14',
    {
      path: { record_id: recordId },
      query: current === 'versions' ? { page, size: 25 } : { page: 1, size: STEM },
    },
    { enabled: current === 'all' || current === 'versions' },
  );
  const changeList = useQ(
    'Q-0023-07',
    {
      path: { project_id: projectId ?? '' },
      query:
        current === 'changes'
          ? { target_id: recordId, page, size: 25 }
          : { target_id: recordId, page: 1, size: STEM },
    },
    // 변경 요청 전체는 줄기(모두)와 변경 요청 종류에서만 쓴다
    { enabled: !!projectId && (current === 'all' || current === 'changes') },
  );
  const openChanges = useQ(
    'Q-0023-07',
    {
      path: { project_id: projectId ?? '' },
      query: { target_id: recordId, status: '열림', page: 1, size: 25 },
    },
    { enabled: !!projectId },
  );
  // 지금 열린 것과 재확인 종류의 수는 이 기록이 다시 봐야 할 열린 것 하나로 — 요구 상세 머리와 같은 조회다.
  // 이 기록이 원인인 것과 닫힌 것(해결 유형마다)은 재확인 종류를 열었을 때만 읽는다
  const openTargets = useRechecks(projectId ?? '', [{ target_id: recordId }], {
    enabled: !!projectId,
  });
  const rechecks = useRechecks(
    projectId ?? '',
    [{ target_id: recordId }, { cause_rec_id: recordId }],
    { closed: true, enabled: !!projectId && current === 'rechecks' },
  );
  const openRechecks = openTargets.items;
  const audits = useQ(
    'Q-0019-09',
    { query: { target_id: recordId, target_kind: kind, page: 1, size: STEM } },
    { enabled: current === 'all', retry: false },
  );
  const changes = changeList.data?.items ?? [];
  const opened = openChanges.data?.items ?? [];
  const setKind = (next: Kind) => {
    const params = new URLSearchParams(search);
    if (next === 'all') params.delete('history');
    else params.set('history', next);
    setSearch(params, { replace: true });
    setPage(1);
  };
  const changeLink = (id: string | undefined, label: string) =>
    id && projectId ? (
      <Link
        to={`/projects/${encodeURIComponent(projectId)}/changes/${encodeURIComponent(id)}`}
        className="text-text-link underline"
      >
        {label}
      </Link>
    ) : (
      label
    );

  const latest = versions.data?.total ?? 0;
  const [reverted, setReverted] = useState<RevertResult | null>(null);
  // 비교에서 고른 지난 버전으로 되돌리기 — 프로젝트를 모르면 두지 않는다
  const revert = projectId
    ? (from: number, to: number) => (
        <RevertControl
          recordId={recordId}
          projectId={projectId}
          record={record.data}
          canWrite={canWrite}
          latest={latest}
          target={revertTarget(from, to, latest)}
          onResult={setReverted}
        />
      )
    : undefined;
  return (
    <section
      data-screen-id="PG-COM-18"
      data-design-id={designIds?.kind ?? 'PG-COM-18:kind'}
      className="rounded-card border border-surface-border bg-surface-raised p-4"
    >
      {kind === '테이블' ? (
        // 컬럼 · 제약 · 인덱스은 따로 버전을 가져 테이블의 버전 목록과 비교에 들지 않는다
        <p className="mb-4 text-md text-text-muted">
          컬럼 · 제약 · 인덱스을 고친 것은 이 이력에 나오지 않습니다. 본문의 각 줄의 이력에서 봅니다
        </p>
      ) : null}
      {opened.length || openRechecks?.length ? (
        <div className="mb-4" data-design-id={designIds?.open}>
          <h2 className="mb-2 text-lg font-bold text-text-strong">{t('history.open')}</h2>
          {opened.length ? (
            <DataTable
              label={t('history.open')}
              rows={opened}
              rowKey={(item) => item.id ?? ''}
              emptyText=""
              columns={[
                { key: 'kind', header: t('chg.tgt.kind'), cell: () => t('history.changes') },
                {
                  key: 'what',
                  header: t('history.what'),
                  cell: (item) => changeLink(item.id, item.reason || t('chg.cmp.empty')),
                },
                { key: 'at', header: t('history.at'), cell: (item) => when(item.at) },
                {
                  key: 'status',
                  header: t('chg.col.status'),
                  cell: (item) => <StatusBadge tone="progress">{item.status}</StatusBadge>,
                },
              ]}
            />
          ) : null}
          {projectId && openRechecks?.length ? (
            <RecheckTable
              projectId={projectId}
              items={openRechecks}
              label={t('history.openRechecks')}
              emptyText=""
            />
          ) : null}
        </div>
      ) : null}
      {record.data?.trashed_at ? (
        <p data-design-id="PG-COM-18:trash" className="mb-2 text-md text-text-muted">
          {t('history.trashed', {
            at: when(record.data.trashed_at),
            who: personLabel(names, record.data.trashed_by_id),
          })}
        </p>
      ) : null}
      <Tabs
        label={t('history.kind')}
        items={[
          { id: 'all', label: t('history.all') },
          { id: 'versions', label: t('history.versions'), count: versions.data?.total },
          {
            id: 'changes',
            label: t('history.changes'),
            count: changeList.data?.total,
            hidden: !projectId,
          },
          {
            id: 'rechecks',
            label: t('history.rechecks'),
            count: openTargets.open,
            hidden: !projectId,
          },
          { id: 'audit', label: t('history.audit') },
        ]}
        value={current}
        onChange={setKind}
      >
        {current === 'audit' ? (
          <div data-design-id={designIds?.audit}>
            <AuditPanel
              key={recordId}
              target={{ target_id: recordId, target_kind: kind }}
              names={names}
            />
          </div>
        ) : current === 'rechecks' && projectId ? (
          rechecks.error ? (
            <ErrorState
              error={rechecks.error}
              title={t('recheck.failed')}
              onRetry={rechecks.refetch}
            />
          ) : (
            <>
              {rechecks.items && rechecks.open !== undefined ? (
                <p className="mb-2 text-md text-text-muted">
                  {rechecks.complete
                    ? t('history.recheckCount', {
                        open: rechecks.open ?? 0,
                        total: rechecks.total ?? 0,
                      })
                    : t('history.recheckCountPending', { open: rechecks.open ?? 0 })}
                  {rechecks.truncated ? ` · ${t('recheck.truncated')}` : null}
                </p>
              ) : null}
              <div data-design-id={designIds?.rechecks}>
                <RecheckTable
                  projectId={projectId}
                  items={rechecks.items}
                  label={t('history.recheckTable')}
                  emptyText={t('history.noRechecks')}
                />
              </div>
            </>
          )
        ) : current === 'changes' ? (
          <div data-design-id={designIds?.changes}>
            <DataTable
              label={t('history.changeTable')}
              rows={changeList.data ? changes : undefined}
              paging={
                changeList.data
                  ? { page, size: 25, total: changeList.data.total ?? 0, onPage: setPage }
                  : undefined
              }
              rowKey={(item) => item.id ?? ''}
              emptyText={t('history.noChanges')}
              columns={[
                {
                  key: 'fields',
                  header: t('history.fields'),
                  cell: (item) =>
                    changeLink(
                      item.id,
                      (item.targets ?? [])
                        .filter((target) => target.target_id === recordId)
                        .flatMap((target) => target.changes ?? [])
                        .map((change) => changeFieldName({ ...change, path: change.path ?? {} }, t))
                        .join(' · ') || t('chg.cmp.empty'),
                    ),
                },
                {
                  key: 'who',
                  header: t('chg.col.who'),
                  cell: (item) => personLabel(names, item.acc_id),
                },
                {
                  key: 'reason',
                  header: t('chg.col.reason'),
                  cell: (item) => item.reason || t('chg.cmp.empty'),
                },
                { key: 'status', header: t('chg.col.status'), cell: (item) => item.status },
                { key: 'at', header: t('history.at'), cell: (item) => when(item.at) },
                { key: 'done', header: t('chg.col.done'), cell: (item) => when(item.done_at) },
              ]}
            />
          </div>
        ) : current === 'versions' ? (
          <>
            {versions.isError ? (
              <ErrorState
                error={versions.error}
                onRetry={() => void versions.refetch()}
                retrying={versions.isFetching}
              />
            ) : null}
            {reverted ? (
              <p
                role={reverted.ok ? 'status' : 'alert'}
                className={
                  reverted.ok
                    ? 'mb-2 text-md text-text-default'
                    : 'mb-2 text-md text-tone-danger-fg'
                }
              >
                {reverted.text}
              </p>
            ) : null}
            {versions.data?.total && screen ? (
              <RecordVersionDiff
                recordId={recordId}
                screen={screen}
                key={versions.data.total}
                latest={versions.data.total}
                extra={revert}
                designIds={{
                  compare: designIds?.compare,
                  count: designIds?.diff,
                  only: designIds?.only,
                  prev: designIds?.prev,
                  next: designIds?.next,
                }}
              />
            ) : versions.data?.total ? (
              <VersionCompare
                recordId={recordId}
                key={versions.data.total}
                latest={versions.data.total}
                projectId={projectId}
                extra={revert}
                designIds={{ compare: designIds?.compare, diff: designIds?.diff }}
              />
            ) : null}
            {!versions.isError || versions.data ? (
              <div data-design-id="PG-REQ-03:t-ver">
                <DataTable
                  label={t('req.detail.versions')}
                  columns={[
                    {
                      key: 'at',
                      header: t('history.at'),
                      cell: (item) => when(item.record_version_at),
                    },
                    {
                      key: 'ver',
                      header: t('req.versions.ver'),
                      cell: (item) => <span className="font-mono">{item.ver}</span>,
                    },
                    {
                      key: 'actor',
                      header: t('audit.actor'),
                      cell: (item) => personLabel(names, item.acc_id),
                    },
                    {
                      key: 'what',
                      header: t('history.what'),
                      cell: (item) =>
                        item.proposal_id
                          ? changeLink(item.proposal_id, t('history.fromChange'))
                          : t('history.direct'),
                    },
                    {
                      key: 'origin',
                      header: t('req.versions.origin'),
                      cell: (item) => item.origin,
                    },
                    ...(kind === '요구'
                      ? [
                          {
                            key: 'view',
                            header: t('history.view'),
                            cell: (item: Version) => (
                              <button
                                type="button"
                                className="rounded-sm text-text-link underline"
                                onClick={() => {
                                  const next = new URLSearchParams(search);
                                  next.set('version', String(item.ver));
                                  next.delete('tab');
                                  setSearch(next);
                                }}
                              >
                                {t('history.view.version', { ver: item.ver ?? '' })}
                              </button>
                            ),
                          },
                        ]
                      : []),
                    {
                      key: 'approved',
                      header: t('req.versions.approved'),
                      cell: (item) =>
                        item.approved ? (
                          <StatusBadge tone="success">{t('req.versions.approved')}</StatusBadge>
                        ) : (
                          <span className="text-text-muted">{t('audit.none')}</span>
                        ),
                    },
                  ]}
                  rows={versions.data ? (versions.data.items ?? []) : undefined}
                  rowKey={(item) => String(item.ver)}
                  emptyText={t('req.versions.empty')}
                  paging={
                    versions.data
                      ? { page, size: 25, total: versions.data.total ?? 0, onPage: setPage }
                      : undefined
                  }
                />
              </div>
            ) : null}
          </>
        ) : (
          <>
            {versions.isError ? (
              <ErrorState
                error={versions.error}
                onRetry={() => void versions.refetch()}
                retrying={versions.isFetching}
              />
            ) : null}
            <p className="mb-2 text-md text-text-muted">{t('history.stemNote', { n: STEM })}</p>
            <div data-design-id={designIds?.stem}>
              <DataTable
                label={t('history.stem')}
                rows={
                  versions.data
                    ? stem(
                        versions.data.items ?? [],
                        changes,
                        (audits.data?.items ?? []).map((row, index) => ({
                          ...row,
                          key: String(index),
                        })),
                        actionNames,
                      )
                    : undefined
                }
                rowKey={(row) => row.key}
                emptyText={t('req.versions.empty')}
                columns={[
                  { key: 'at', header: t('history.at'), cell: (row) => when(row.at) },
                  { key: 'kind', header: t('chg.tgt.kind'), cell: (row) => row.kind },
                  {
                    key: 'mark',
                    header: t('history.mark'),
                    cell: (row) => changeLink(row.changeId, row.mark),
                  },
                  {
                    key: 'who',
                    header: t('audit.actor'),
                    cell: (row) => personLabel(names, row.who),
                  },
                  { key: 'what', header: t('history.what'), cell: (row) => row.what },
                  { key: 'where', header: t('history.where'), cell: (row) => row.where },
                  {
                    key: 'approved',
                    header: t('req.versions.approved'),
                    cell: (row) =>
                      row.approved ? (
                        <StatusBadge tone="success">{t('req.versions.approved')}</StatusBadge>
                      ) : null,
                  },
                ]}
              />
            </div>
          </>
        )}
      </Tabs>
      {projectId ? (
        <p className="mt-3">
          <Link
            data-design-id={designIds?.toAudit}
            to={`/projects/${encodeURIComponent(projectId)}/history?target=${encodeURIComponent(recordId)}${kind ? '&kind=' + encodeURIComponent(kind) : ''}`}
            className="text-md text-text-link underline"
          >
            {t('history.toAudit')}
          </Link>
        </p>
      ) : null}
    </section>
  );
}
