import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';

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
import { Skeleton } from '../../../shared/ui/base/skeleton';
import { ErrorState, NotFoundState } from '../../../shared/ui/state/state-panel';
import {
  removeDecision,
  restoreDecision,
  saveDecision,
  useDecisionMembers,
  useDecisionRefresh,
} from '../api/decisions';
import {
  canWriteDecisions,
  draftOf,
  readDecisionValues,
  replacedBy,
  shownStatus,
  supersededOf,
  toFieldValues,
  type StoredStatus,
} from '../model/decisions';
import { DecisionEditor } from './decision-editor';
import { decisionDay } from './decisions-page';
import {
  DecisionName,
  incomingReplaces,
  RelationsTable,
  SupersedeForm,
  useDecisionRelations,
} from './supersede-panel';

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
  const [search, setSearch] = useSearchParams();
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
  const incoming = incomingReplaces(links.relations);
  const superseded = links.loaded ? supersededOf(clauses, incoming) : undefined;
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
  // 반려 — 상태를 반려로 한 새 버전을 남긴다
  const onReject = () =>
    run(
      () =>
        saveDecision(
          decisionId,
          version,
          data.title ?? '',
          toFieldValues(draftOf(data.title ?? '', values), '반려'),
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
      actions={
        <>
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
              {writable && stored === '제안' ? (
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
        extra:
          rechecks.open !== undefined ? (
            <Link
              data-design-id="PG-DEC-03:n-rf"
              to={`${base}/rechecks?target_id=${encodeURIComponent(decisionId)}`}
              className={
                'underline ' + (rechecks.open > 0 ? 'text-tone-warning-fg' : 'text-text-link')
              }
            >
              열린 재확인 {rechecks.open}
            </Link>
          ) : null,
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
        <>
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
              <RecordFieldRow label="올린 사람" value={personLabel(people, data.acc_id)} />
            </dl>
          </RecordSection>
          <RecordSection title="맥락">
            <p data-design-id="PG-DEC-03-T1:d-ctx" className="whitespace-pre-wrap text-lg">
              {values['dec.context'] || '미정'}
            </p>
          </RecordSection>
          <RecordSection title="결정 내용 항목">
            <div className="mb-2" data-design-id="PG-DEC-03-T1:cur">
              <Checkbox
                label="현행본 보기"
                hint="켜면 대체된 조항은 본문 대신 옮겨 간 결정만 보입니다"
                checked={current}
                onChange={(event) => setCurrent(event.target.checked)}
              />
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
                          replacedBy(line['dcl.no'] as string | undefined, incoming).length > 0,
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
                            <DecisionName key={link.id} projectId={projectId} recordId={link.id} />
                          ))}
                        </span>
                      ) : (
                        <span className="text-text-muted">해당 없음</span>
                      );
                    },
                  },
                ]}
              />
            </div>
          </RecordSection>
          <RecordSection title="검토한 대안">
            <p data-design-id="PG-DEC-03-T1:d-alt" className="whitespace-pre-wrap text-lg">
              {values['dec.options'] || '미정'}
            </p>
          </RecordSection>
          <RecordSection title="결과">
            <p data-design-id="PG-DEC-03-T1:d-res" className="whitespace-pre-wrap text-lg">
              {values['dec.result'] || '미정'}
            </p>
          </RecordSection>
          <RecordSection title="대체 관계">
            <div data-design-id="PG-DEC-03-T1:t-sup">
              <RelationsTable
                projectId={projectId}
                relations={links.loaded ? links.relations : undefined}
              />
            </div>
          </RecordSection>
        </>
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
          <TraceLinksPanel key={decisionId} projectId={projectId} recordId={decisionId} />
        </>
      ) : null}
      {tab === 'history' ? (
        <RecordHistoryPanel
          key={decisionId}
          projectId={projectId}
          recordId={decisionId}
          kind="결정"
        />
      ) : null}
    </RecordDetailFrame>
  );
}
