import { useState } from 'react';
import { Link, useNavigate } from 'react-router';

import { useRechecks } from '../../change';
import { approveWithPasskey } from '../../foundation/auth';
import {
  RecordDetailFrame,
  RecordFieldRow,
  RecordLinesTable,
  RecordSection,
  valuesOf,
} from '../../foundation/records';
import { RecordHistoryPanel } from '../../overview';
import { TraceLinksPanel } from '../../trace';
import { HttpError } from '../../../shared/api/http-error';
import { problemShape } from '../../../shared/api/problem-display';
import { personLabel, useProjectPeople } from '../../../shared/api/use-project-people';
import {
  APPROVE_ACTION,
  canDoIn,
  useProjectPermissions,
} from '../../../shared/api/use-project-permissions';
import { useRecord } from '../../../shared/api/use-record';
import { t } from '../../../shared/i18n/t';
import { formatWhen } from '../../../shared/lib/when';
import { Button } from '../../../shared/ui/base/button';
import { Checkbox } from '../../../shared/ui/base/field';
import { LinkButton } from '../../../shared/ui/base/link-button';
import { StatusBadge } from '../../../shared/ui/base/status-badge';
import { Skeleton } from '../../../shared/ui/base/skeleton';
import { ErrorState, NotFoundState } from '../../../shared/ui/state/state-panel';
import {
  removeDecision,
  restoreDecision,
  saveDecision,
  useDecisionMembers,
  useDecisionRefresh,
  useDecisions,
} from '../api/decisions';
import { useQ } from '../../../shared/api/queries.generated';
import {
  canWriteDecisions,
  draftOf,
  readDecisionValues,
  replacedBy,
  shownStatus,
  statusTone,
  type StoredStatus,
} from '../model/decisions';
import { DecisionEditor } from './decision-editor';
import { decisionDay } from './decisions-page';
import {
  DecisionName,
  RelationsTable,
  SupersedeForm,
  useDecisionRelations,
} from './supersede-panel';
import { useConditionParams } from '../../../shared/ui/list-conditions/use-condition-params';

const TABS = [
  { id: 'body', label: '본문' },
  { id: 'trace', label: '추적 링크' },
  { id: 'history', label: '이력' },
] as const;

type Confirm = 'remove' | 'reject' | null;

/**
 * 의사결정 상세 — 결정 한 건을 읽고, 제안된 결정을 채택하거나 반려하고, 채택된 결정은 변경 요청으로 바꾼다. 이 결정이 바꾼 결정과 이 결정을 바꾼 결정을
 * 따라간다. 편집은 같은 자리의 전체 폭 양식에서 한다(창을 띄우지 않는다).
 */
export function DecisionDetailPage({
  projectId,
  decisionId,
}: {
  projectId: string;
  decisionId: string;
}) {
  const navigate = useNavigate();
  const [search, setSearch] = useConditionParams();
  const base = '/projects/' + encodeURIComponent(projectId);
  const tab = TABS.find((item) => item.id === search.get('tab'))?.id ?? 'body';
  const param = (name: string, value: string | undefined) => {
    const next = new URLSearchParams(search);
    if (value === undefined) next.delete(name);
    else next.set(name, value);
    setSearch(next);
  };
  const asked = Number(search.get('version')) || undefined;
  const latest = useRecord({ path: { record_id: decisionId } });
  const viewing = asked !== undefined && latest.data !== undefined && asked !== latest.data.version;
  const past = useRecord(
    { path: { record_id: decisionId }, query: { version: asked ?? 1 } },
    { enabled: viewing },
  );
  const record = viewing ? past : latest;
  const refresh = useDecisionRefresh(projectId, decisionId);
  const permissions = useProjectPermissions(projectId);
  const canWrite = canWriteDecisions(permissions.data);
  const canApprove = canDoIn(permissions.data, APPROVE_ACTION);
  const members = useDecisionMembers(projectId);
  const people = useProjectPeople(projectId);
  const rechecks = useRechecks(projectId, [{ target_id: decisionId }]);
  const links = useDecisionRelations(decisionId);
  const openChanges = useQ(
    'Q-0023-07',
    {
      path: { project_id: projectId },
      query: { target_id: decisionId, status: '열림', page: 1, size: 25 },
    },
    { retry: false },
  );
  // 관련 요구 — 결정 목록 조회를 이 결정의 번호로 찾아 그 줄의 「관련 요구」를 쓴다(링크마다 따로 읽지 않는다)
  const listed = useDecisions(
    projectId,
    {
      keyword: latest.data?.no ?? '',
      status: '',
      owner: '',
      all: true,
      sort: 'no',
      page: 1,
      size: 25,
    },
    !!latest.data?.no,
  );
  const previous = useRecord(
    {
      path: { record_id: decisionId },
      query: { version: Math.max(1, (asked ?? latest.data?.version ?? 1) - 1) },
    },
    { enabled: (asked ?? latest.data?.version ?? 1) > 1, retry: false },
  );
  const [current, setCurrent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const editing = search.get('edit') === '1';

  if (record.isError && !record.data) {
    if (record.error instanceof HttpError && problemShape(record.error) === 'not-found') {
      return <NotFoundState onHome={() => navigate('/')} />;
    }
    return (
      <ErrorState
        error={record.error}
        title="결정을 불러오지 못했습니다"
        onRetry={() => void record.refetch()}
        retrying={record.isFetching}
      />
    );
  }
  if (!record.data) {
    return (
      <div role="status" aria-label={t('common.loading')} className="flex flex-col gap-3">
        <Skeleton className="h-6 w-64" />
        <Skeleton className="h-32 w-full" />
      </div>
    );
  }

  const data = record.data;
  const values = readDecisionValues(valuesOf(data));
  const version = data.version;
  const latestVersion = latest.data?.version ?? version;
  const stored = (values['dec.status'] ?? '제안') as StoredStatus;
  const status = shownStatus(stored, version, data.approved_version);
  const approvedNow = data.approved_version !== undefined && data.approved_version === version;
  const trashed = !!data.trashed_at;
  const clauses = values['dcl_lines'] ?? [];
  const before =
    version > 1 && previous.data
      ? (readDecisionValues(valuesOf(previous.data))['dcl_lines'] ?? [])
      : undefined;
  const changedFromBefore = (line: { line_id?: number; 'dcl.text'?: string }) => {
    if (version <= 1) return '첫 버전';
    if (!before) return '…';
    const old = before.find((item) => item.line_id === line.line_id);
    return !old ? '더함' : old['dcl.text'] !== line['dcl.text'] ? '바뀜' : '같음';
  };
  const row = listed.data?.items.find((item) => item.id === decisionId);
  const related = row?.related_requirements;
  // 대체 표시와 대체한(대체할) 결정 — 대체하는 결정이 승인본인지는 서버가 가른다
  const incoming = row?.replaced_by ?? [];
  const superseded = row?.superseded;
  const openChangeCount = openChanges.data?.total;
  const reload = () => {
    void refresh();
    links.refetch();
  };
  const fail = (error: unknown, fallback: string) =>
    setNote({
      ok: false,
      text:
        error instanceof HttpError && problemShape(error) === 'stale-version'
          ? '다른 사람이 먼저 고쳤습니다 — 새로 불러온 뒤 다시 해 주세요'
          : error instanceof HttpError && error.detail
            ? error.detail
            : fallback,
    });
  const run = async (work: () => Promise<void>, done: string, fallback: string) => {
    setBusy(true);
    setNote(null);
    try {
      await work();
      setConfirm(null);
      setNote({ ok: true, text: done });
      reload();
    } catch (error) {
      fail(error, fallback);
    } finally {
      setBusy(false);
    }
  };

  // 채택 — 내가 본 버전을 도전값에 묶고 패스키로 본인임을 다시 확인한다
  const onAdopt = () =>
    run(
      async () => {
        await approveWithPasskey({
          target_kind: '기록(종류 무관)',
          target_id: decisionId,
          target_version: version,
          project_id: projectId,
        });
      },
      '채택했습니다',
      '채택하지 못했습니다',
    );
  // 반려 — 상태만 바꾼 새 버전을 남긴다(승인 권한자의 일이라 다른 칸은 읽은 그대로 보낸다)
  const onReject = () =>
    run(
      () =>
        saveDecision(
          decisionId,
          version,
          data.title ?? '',
          { ...(valuesOf(data) as Record<string, unknown>), 'dec.status': '반려' },
          crypto.randomUUID(),
        ),
      '반려했습니다',
      '반려하지 못했습니다',
    );
  const everApproved = data.approved_version !== undefined;
  const onRemove = async () => {
    setBusy(true);
    setNote(null);
    try {
      await removeDecision(decisionId, version);
      await refresh();
      if (everApproved) {
        setConfirm(null);
        setNote({ ok: true, text: '범위에서 뺐습니다' });
      } else {
        void navigate(base + '/decisions');
      }
    } catch (error) {
      fail(error, '지우지 못했습니다');
    } finally {
      setBusy(false);
    }
  };
  const onRestore = () =>
    run(() => restoreDecision(decisionId, version), '복원했습니다', '복원하지 못했습니다');

  if (editing && !viewing && canWrite && !trashed && (approvedNow || stored === '제안')) {
    return (
      <DecisionEditor
        key={decisionId + ':' + version}
        projectId={projectId}
        editing={{ id: decisionId, no: data.no, version, status: stored }}
        propose={approvedNow}
        initial={draftOf(data.title ?? '', values)}
        onCancel={() => param('edit', undefined)}
        onSaved={(savedId) => {
          if (approvedNow) {
            void navigate(`${base}/changes/${encodeURIComponent(savedId)}`);
          } else {
            reload();
            param('edit', undefined);
          }
        }}
      />
    );
  }

  const writable = !viewing && canWrite && !trashed;
  return (
    <RecordDetailFrame
      screenId="PG-DEC-03"
      back={{ to: base + '/decisions', label: '결정 기록으로', designId: 'PG-DEC-03:parent' }}
      titleDesignId="PG-DEC-03:title"
      title={`${data.no} ${data.title ?? ''}`.trim()}
      titleBadge={
        <span data-design-id="PG-DEC-03:st" className="flex flex-wrap gap-1">
          <StatusBadge tone={statusTone(status)}>{status}</StatusBadge>
          {superseded ? <StatusBadge tone="neutral">{superseded}</StatusBadge> : null}
        </span>
      }
      actions={
        <>
          <LinkButton data-design-id="PG-DEC-03:b-dq" to={base + '/decision-requests?new=1'}>
            결정 요청 올리기
          </LinkButton>
          <LinkButton data-design-id="PG-DEC-03:b-doc" to={base + '/documents/decisions'}>
            문서 보기
          </LinkButton>
          {trashed || stored === '폐기' ? (
            writable || (trashed && canWrite) ? (
              <Button
                data-design-id="PG-DEC-03:b-rest"
                variant="primary"
                busy={busy}
                disabled={approvedNow}
                onClick={() => void onRestore()}
              >
                복원
              </Button>
            ) : null
          ) : viewing ? (
            <Button variant="primary" onClick={() => param('version', undefined)}>
              지금 버전으로
            </Button>
          ) : approvedNow ? (
            writable ? (
              <Button
                data-design-id="PG-DEC-03:b-cr"
                variant="primary"
                onClick={() => param('edit', '1')}
              >
                변경 요청으로 올리기
              </Button>
            ) : null
          ) : (
            <>
              {writable && stored === '제안' ? (
                <Button data-design-id="PG-DEC-03:b-edit" onClick={() => param('edit', '1')}>
                  편집
                </Button>
              ) : null}
              {!viewing && !trashed && stored === '제안' && canApprove ? (
                <Button
                  data-design-id="PG-DEC-03:b-rej"
                  disabled={busy}
                  onClick={() => {
                    setNote(null);
                    setConfirm('reject');
                  }}
                >
                  반려
                </Button>
              ) : null}
              {writable ? (
                <Button
                  data-design-id={everApproved ? 'PG-DEC-03:b-arch' : 'PG-DEC-03:b-discard'}
                  variant="danger"
                  disabled={busy}
                  onClick={() => {
                    setNote(null);
                    setConfirm('remove');
                  }}
                >
                  {everApproved ? '범위에서 빼기' : '초안 버리기'}
                </Button>
              ) : null}
              {!viewing && !trashed && stored === '제안' && canApprove ? (
                <Button
                  data-design-id="PG-DEC-03:b-adopt"
                  variant="primary"
                  busy={busy}
                  busyLabel="패스키 확인 중…"
                  onClick={() => void onAdopt()}
                >
                  채택
                </Button>
              ) : null}
            </>
          )}
        </>
      }
      notices={
        <>
          {trashed ? (
            <p
              role="note"
              className="mb-3 rounded-card border border-tone-warning-border bg-tone-warning-bg px-4 py-3 text-md text-tone-warning-fg"
            >
              휴지통에 있는 결정입니다({formatWhen(data.trashed_at)}에 옮김) — [복원]으로 되돌립니다
            </p>
          ) : null}
          {confirm ? (
            <div
              role="group"
              aria-label={confirm === 'reject' ? '반려 확인' : '지우기 확인'}
              className="mb-3 flex flex-wrap items-center gap-2 rounded-card border border-tone-warning-border bg-tone-warning-bg p-3"
            >
              <span className="text-md text-text-strong">
                {confirm === 'reject'
                  ? `반려합니다: ${data.no} — 상태가 반려인 새 버전이 남습니다`
                  : everApproved
                    ? `범위에서 뺍니다: ${data.no} — 버전은 남고 「모두 보기」로 보이며 [복원]으로 되돌립니다`
                    : `초안을 버립니다: ${data.no} — 휴지통으로 옮기고, 휴지통에서 복원할 수 있습니다`}
              </span>
              <Button
                variant="danger"
                busy={busy}
                onClick={() => void (confirm === 'reject' ? onReject() : onRemove())}
              >
                {confirm === 'reject' ? '반려' : everApproved ? '범위에서 빼기' : '버리기'}
              </Button>
              <Button disabled={busy} onClick={() => setConfirm(null)}>
                {t('common.cancel')}
              </Button>
            </div>
          ) : null}
          {note ? (
            <p
              role={note.ok ? 'status' : 'alert'}
              className={'mb-2 ' + (note.ok ? 'text-tone-success-fg' : 'text-tone-danger-fg')}
            >
              {note.text}
            </p>
          ) : null}
        </>
      }
      meta={{
        state: superseded ? `${status} · ${superseded}` : status,
        version,
        latestVersion,
        onVersion: (value) => param('version', value === undefined ? undefined : String(value)),
        versionDesignId: 'PG-DEC-03:ver',
        extra: (
          <>
            {openChangeCount ? (
              <Link
                data-design-id="PG-DEC-03:n-cr"
                to={`${base}/decisions/${encodeURIComponent(decisionId)}?tab=history&history=changes`}
                className="text-tone-warning-fg underline"
              >
                열린 변경 요청 {openChangeCount}
              </Link>
            ) : null}
            {rechecks.open !== undefined ? (
              <Link
                data-design-id="PG-DEC-03:n-rf"
                to={`${base}/decisions/${encodeURIComponent(decisionId)}?tab=history&history=rechecks`}
                className={
                  'underline ' + (rechecks.open > 0 ? 'text-tone-warning-fg' : 'text-text-link')
                }
              >
                열린 재확인 {rechecks.open}
              </Link>
            ) : null}
          </>
        ),
        approvedVersion: data.approved_version,
        at: data.record_version_at,
      }}
      tabs={{
        designId: 'PG-DEC-03:tabs',
        label: '의사결정 상세의 면',
        items: TABS.map((item) => ({ id: item.id, label: item.label })),
        value: tab,
        onChange: (value) => param('tab', value === 'body' ? undefined : value),
      }}
    >
      {tab === 'body' ? (
        <div className="grid gap-4 desktop:grid-cols-12">
          <div className="min-w-0 desktop:col-span-8">
            <RecordSection title="맥락과 정한 내용">
              <h3 className="mb-1 text-md font-semibold text-text-muted">맥락</h3>
              <p data-design-id="PG-DEC-03-T1:d-ctx" className="mb-4 whitespace-pre-wrap text-lg">
                {values['dec.context'] || '미정'}
              </p>
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-md font-semibold text-text-muted">결정 내용 항목</h3>
                <div data-design-id="PG-DEC-03-T1:cur">
                  <Checkbox
                    label="현행본 보기"
                    hint="켜면 대체된 조항은 본문 대신 옮겨 간 결정만 보입니다"
                    checked={current}
                    onChange={(event) => setCurrent(event.target.checked)}
                  />
                </div>
              </div>
              <div data-design-id="PG-DEC-03-T1:t-cl">
                <RecordLinesTable
                  label="결정 내용 항목"
                  columns={[
                    { key: 'dcl.no', label: '조항', mono: true },
                    { key: 'dcl.text', label: '본문' },
                  ]}
                  lines={clauses}
                  emptyText="적은 조항이 없습니다"
                  editing={
                    current
                      ? {
                          active: (line) =>
                            replacedBy(line['dcl.no'] as string | undefined, incoming).some(
                              (link) => !link.planned,
                            ),
                          cell: (key) =>
                            key === 'dcl.text' ? (
                              <span className="text-text-muted">대체됨 — 옮겨 간 결정은 옆 칸</span>
                            ) : undefined,
                        }
                      : undefined
                  }
                  extra={[
                    {
                      key: 'replaced',
                      header: '대체 표시',
                      cell: (line) => {
                        const by = replacedBy(line['dcl.no'] as string | undefined, incoming);
                        return by.length ? (
                          <span className="flex flex-col">
                            {by.map((link) => (
                              <span key={link.id} className="flex flex-wrap items-center gap-1">
                                <DecisionName projectId={projectId} recordId={link.id} />
                                {link.planned ? (
                                  <StatusBadge tone="neutral">대체 예정</StatusBadge>
                                ) : null}
                              </span>
                            ))}
                          </span>
                        ) : (
                          <span className="text-text-muted">해당 없음</span>
                        );
                      },
                    },
                    {
                      key: 'changed',
                      header: '앞 버전에서 바뀜',
                      cell: (line) => {
                        const mark = changedFromBefore(
                          line as { line_id?: number; 'dcl.text'?: string },
                        );
                        return mark === '바뀜' || mark === '더함' ? (
                          <StatusBadge tone="progress">{mark}</StatusBadge>
                        ) : (
                          <span className="text-text-muted">{mark}</span>
                        );
                      },
                    },
                  ]}
                />
              </div>
            </RecordSection>
          </div>
          <div className="min-w-0 desktop:col-span-4">
            <RecordSection title="개요">
              <dl data-design-id="PG-DEC-03-T1:d-meta">
                <RecordFieldRow label="결정일" value={decisionDay(values['dec.date']) || '미정'} />
                <RecordFieldRow
                  label="담당"
                  value={
                    values['dec.owner']
                      ? (members.names.get(values['dec.owner']) ?? '프로젝트 구성원이 아닌 사람')
                      : '미정'
                  }
                />
                <div className="flex gap-3 py-1 text-lg">
                  <dt className="w-24 shrink-0 text-text-muted">관련 요구</dt>
                  <dd className="flex min-w-0 flex-wrap gap-x-2">
                    {related === undefined ? (
                      <span className="text-text-muted">…</span>
                    ) : related.length ? (
                      related.map((item) => (
                        <Link
                          key={item.id}
                          to={base + '/requirements/' + encodeURIComponent(item.id)}
                          className="font-mono text-text-link underline"
                        >
                          {item.no}
                        </Link>
                      ))
                    ) : (
                      <span className="text-text-muted">
                        해당 없음 — [추적 링크] 탭에서 잇습니다
                      </span>
                    )}
                  </dd>
                </div>
                <RecordFieldRow label="올린 사람" value={personLabel(people, data.acc_id)} />
              </dl>
            </RecordSection>
          </div>
          <div className="min-w-0 desktop:col-span-12">
            <RecordSection title="대안과 결과">
              <div className="grid gap-4 tablet:grid-cols-2">
                <div>
                  <h3 className="mb-1 text-md font-semibold text-text-muted">검토한 대안</h3>
                  <p data-design-id="PG-DEC-03-T1:d-alt" className="whitespace-pre-wrap text-lg">
                    {values['dec.options'] || '미정'}
                  </p>
                </div>
                <div>
                  <h3 className="mb-1 text-md font-semibold text-text-muted">결과</h3>
                  <p data-design-id="PG-DEC-03-T1:d-res" className="whitespace-pre-wrap text-lg">
                    {values['dec.result'] || '미정'}
                  </p>
                </div>
              </div>
            </RecordSection>
            <RecordSection title="대체 관계">
              <div data-design-id="PG-DEC-03-T1:t-sup">
                <RelationsTable
                  projectId={projectId}
                  relations={links.loaded ? links.relations : undefined}
                />
              </div>
            </RecordSection>
          </div>
        </div>
      ) : null}
      {tab === 'trace' ? (
        <>
          {writable ? (
            <SupersedeForm
              projectId={projectId}
              recordId={decisionId}
              version={version}
              onLinked={reload}
            />
          ) : null}
          <TraceLinksPanel
            key={decisionId}
            projectId={projectId}
            recordId={decisionId}
            designIds={{ up: 'PG-DEC-03-T2:t-up', down: 'PG-DEC-03-T2:t-down' }}
          />
        </>
      ) : null}
      {tab === 'history' ? (
        <RecordHistoryPanel
          canWrite={canWrite}
          key={decisionId}
          projectId={projectId}
          recordId={decisionId}
          kind="결정"
          designIds={{
            kind: 'PG-DEC-03-T3:kind',
            open: 'PG-DEC-03-T3:t-open',
            stem: 'PG-DEC-03-T3:t-stem',
            compare: 'PG-DEC-03-T3:d-cmp',
            diff: 'PG-DEC-03-T3:n-diff',
            changes: 'PG-DEC-03-T3:t-cr',
            rechecks: 'PG-DEC-03-T3:t-rf',
            audit: 'PG-DEC-03-T3:t-aud',
            toAudit: 'PG-DEC-03-T3:b-aud',
          }}
        />
      ) : null}
    </RecordDetailFrame>
  );
}
