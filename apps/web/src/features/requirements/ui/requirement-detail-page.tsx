import { useRequirementRefresh } from '../api/refresh';
import { useAreas } from '../api/areas';

import { useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate, useSearchParams } from 'react-router';

import { approveWithPasskey } from '../../foundation/auth';
import { TraceLinksPanel } from '../../trace';
import { RecordHistoryPanel } from '../../overview';
import { proposeChange, useRechecks, useResubmitValues } from '../../change';
import { applyFormErrors } from '../../../shared/api/form-errors';
import { useRecord } from '../../../shared/api/use-record';
import { HttpError } from '../../../shared/api/http-error';
import { problemShape } from '../../../shared/api/problem-display';
import { t } from '../../../shared/i18n/t';
import { Button } from '../../../shared/ui/base/button';
import { SelectField, TextField } from '../../../shared/ui/base/field';
import { Skeleton } from '../../../shared/ui/base/skeleton';
import { DataTable } from '../../../shared/ui/data-grid/data-table';
import { PageHead } from '../../../shared/ui/page-head/page-head';
import { ErrorState, NotFoundState } from '../../../shared/ui/state/state-panel';
import {
  fieldValuesOf,
  isApprovedState,
  newCriteriaLine,
  readFieldValues,
  toFieldValues,
  type CriteriaLine,
} from '../model/requirements';
import { saveRequirementVersion } from '../api/requirements';
import { AssignmentField } from './assignment-field';
import { RequirementEditor } from './requirement-editor';
import { RequirementFamily } from './requirement-family';
import { ApprovalRequestAction, requestedWhen } from './approval-request-action';
import { TrashConfirm, trashSummary } from './trash';
import { restoreRecord, useTrashRefresh } from '../api/trash';
import { useApprovalRequests } from '../api/approval-requests';
import { personLabel, useProjectPeople } from '../../../shared/api/use-project-people';
import {
  APPROVE_ACTION,
  canDoIn,
  canWriteKind,
  useProjectPermissions,
} from '../../../shared/api/use-project-permissions';

import { Tabs } from '../../../shared/ui/base/tabs';

const DETAIL_TABS = [
  { id: 'body', label: 'req.detail.body' },
  { id: 'criteria', label: 'req.detail.criteria' },
  { id: 'family', label: 'req.detail.family' },
  { id: 'trace', label: 'req.detail.trace' },
  { id: 'history', label: 'req.detail.history' },
] as const;

/** 버전을 만든 시각 — 날짜와 시 · 분 */
function when(iso: string | undefined): string {
  return iso
    ? new Date(iso).toLocaleString('ko-KR', { dateStyle: 'short', timeStyle: 'short' })
    : '';
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mb-4 rounded-card border border-surface-border bg-surface-raised p-4">
      <h2 className="mb-3 text-xl font-bold text-text-strong">{title}</h2>
      {children}
    </section>
  );
}

function Row({ label, value, designId }: { label: string; value: string; designId?: string }) {
  return (
    <div className="flex gap-3 py-1 text-lg" data-design-id={designId}>
      <dt className="w-24 shrink-0 text-text-muted">{label}</dt>
      <dd className="min-w-0 text-text-default">{value || t('req.value.none')}</dd>
    </div>
  );
}

/**
 * 요구사항 상세 — 본문 · 수용 기준 · 버전 이력.
 * 초안은 [편집]으로 고치고(새 버전이 된다), 승인된 요구는 고칠 수 없다(변경 요청으로).
 */
export function RequirementDetailPage({
  projectId,
  requirementId,
}: {
  projectId: string;
  requirementId: string;
}) {
  const navigate = useNavigate();
  const [search, setSearch] = useSearchParams();
  // 위쪽이 바뀌어 이 요구에서 다시 볼 것 — 열린 재확인 대상의 수(닫는 곳은 변경 관리)
  const rechecks = useRechecks(projectId, [{ target_id: requirementId }]);
  const tab = DETAIL_TABS.find((item) => item.id === search.get('tab'))?.id ?? 'body';
  const setTab = (value: (typeof DETAIL_TABS)[number]['id']) => {
    const next = new URLSearchParams(search);
    if (value === 'body') next.delete('tab');
    else next.set('tab', value);
    setSearch(next);
  };
  const refresh = useRequirementRefresh(projectId, requirementId);
  // 변경 요청 목록의 [변경 요청 올리기]에서 고른 기록은 올리기 패널이 열린 채로 온다
  const [editing, setEditing] = useState(search.get('propose') === '1');
  // 변경 관리의 [다시 올리기] — 낡은 요청이 바꾸려던 값을 채운 채 올리기 패널이 열린다
  const again = useResubmitValues(search.get('again'), requirementId);
  const areas = useAreas(projectId);
  const [lineEditing, setLineEditing] = useState<number | null>(null);
  const [lineKind, setLineKind] = useState<'수용 기준' | '업무 규칙'>('수용 기준');
  // ?version=n — 지난 버전을 읽기 전용으로 본다(지금 버전과 같으면 지금 버전)
  const asked = Number(search.get('version')) || undefined;
  const latest = useRecord({ path: { record_id: requirementId } });
  const viewing = asked !== undefined && latest.data !== undefined && asked !== latest.data.version;
  const past = useRecord(
    { path: { record_id: requirementId }, query: { version: asked ?? 1 } },
    { enabled: viewing },
  );
  const record = viewing ? past : latest;
  const showVersion = (value: number | undefined) => {
    const next = new URLSearchParams(search);
    if (value === undefined) next.delete('version');
    else next.set('version', String(value));
    setSearch(next);
  };
  const lineForm = useForm<{ text: string; reason: string }>({
    defaultValues: { text: '', reason: '' },
  });
  // 빼려고 고른 줄 — 줄 아래에서 한 번 확인받고(창을 띄우지 않음) 빼거나 빼는 변경 요청을 올린다
  const [lineRemoving, setLineRemoving] = useState<number | null>(null);
  const [lineBusy, setLineBusy] = useState(false);
  const [lineFailure, setLineFailure] = useState<string | null>(null);
  const lineKey = useRef<string | null>(null);
  const [approving, setApproving] = useState(false);
  const [approveNote, setApproveNote] = useState<{ ok: boolean; text: string } | null>(null);
  // 결재할 일에서 연 승인 — 그 요청을 도전값에 함께 묶는다
  const fromRequestId = search.get('approval_request');
  const requests = useApprovalRequests(projectId, 1, 100, !!fromRequestId);
  const fromRequest = requests.data?.items.find((item) => item.id === fromRequestId);
  // 올린 사람 이름은 결재 요청에서 열었을 때만 읽는다
  const people = useProjectPeople(fromRequestId ? projectId : undefined);
  const [newChild, setNewChild] = useState(false);
  // 휴지통으로 옮기기 — 창 없이 머리 아래에서 한 번 확인
  const [trashing, setTrashing] = useState(false);
  const [trashNote, setTrashNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [restoring, setRestoring] = useState(false);
  const trashRefresh = useTrashRefresh(projectId);
  // 단추는 내 유효 권한으로 가린다 — 누른 뒤 거부되는 단추를 남기지 않는다(대상마다 달라지는 조건은 서버가 판정)
  const permissions = useProjectPermissions(projectId);
  const canWrite = canWriteKind(permissions.data, '요구');
  const canApprove = canDoIn(permissions.data, APPROVE_ACTION);

  if (record.isError && !record.data) {
    if (record.error instanceof HttpError && problemShape(record.error) === 'not-found') {
      return <NotFoundState onHome={() => navigate('/')} />;
    }
    return (
      <ErrorState
        error={record.error}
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
  const values = readFieldValues(fieldValuesOf(data));
  const lines: readonly CriteriaLine[] = values['aci_lines'] ?? [];
  const version = data.version;
  const approved = isApprovedState(data.state);
  const latestVersion = latest.data?.version ?? version;
  // 요청이 지금 보는 버전의 것일 때만 묶는다 — 지난 버전의 요청이면 바로 한 승인으로 다룬다
  const boundRequest =
    fromRequest && fromRequest.target_id === requirementId && fromRequest.target_version === version
      ? fromRequest
      : undefined;
  const reload = () => {
    void refresh();
  };

  // 승인 — 내가 본 버전을 도전값에 묶고, 패스키로 본인임을 다시 확인한다
  const onApprove = async () => {
    setApproving(true);
    setApproveNote(null);
    try {
      await approveWithPasskey({
        target_kind: '요구',
        target_id: requirementId,
        target_version: version,
        project_id: projectId,
        ...(boundRequest ? { approval_request_id: boundRequest.id } : {}),
      });
      setApproveNote({ ok: true, text: t('req.approve.done', { version }) });
      reload();
    } catch (error) {
      const shape = error instanceof HttpError ? problemShape(error) : null;
      setApproveNote({
        ok: false,
        text:
          shape === 'action-blocked'
            ? t('req.approve.forbidden')
            : shape === 'stale-version'
              ? t('req.approve.stale')
              : t('req.approve.failed'),
      });
    } finally {
      setApproving(false);
    }
  };

  /**
   * 줄 더하기 · 고치기 · 빼기 — 초안이면 새 버전으로 저장하고, 승인된 요구이면 승인본을 바꾸지 않고 그 줄만 바꾸는
   * 변경 요청을 올린 뒤 그 요청으로 간다(승인되기 전에는 승인본이 그대로다).
   */
  const submitLine = async (
    change:
      | { kind: 'add'; text: string }
      | { kind: 'edit'; index: number; text: string }
      | { kind: 'remove'; index: number },
    reason: string,
  ) => {
    const group = values['req.group'];
    const kind = values['req.class'];
    const status = values['req.status'];
    if (!approved && (!group || !kind || !status)) {
      setLineFailure(t('req.edit.failed'));
      return;
    }
    setLineBusy(true);
    setLineFailure(null);
    lineKey.current ??= crypto.randomUUID();
    const added =
      change.kind === 'add'
        ? { ...newCriteriaLine(change.text, lines), 'aci.line_kind': lineKind }
        : null;
    try {
      if (approved) {
        const target = change.kind === 'add' ? undefined : lines[change.index];
        const path =
          change.kind === 'add'
            ? { array: 'aci_lines', client_line_key: 'n1' }
            : change.kind === 'edit'
              ? { field: 'aci.text', array: 'aci_lines', line_id: target?.line_id }
              : { array: 'aci_lines', line_id: target?.line_id };
        const created = await proposeChange(
          projectId,
          {
            target_id: requirementId,
            seen_ver: version,
            changes: [
              {
                path,
                new_value:
                  change.kind === 'add'
                    ? added
                    : change.kind === 'edit'
                      ? change.text.trim()
                      : null,
              },
            ],
          },
          reason,
          lineKey.current,
        );
        lineKey.current = null;
        void navigate(`/projects/${projectId}/changes/${created}`);
        return;
      }
      const nextLines =
        change.kind === 'add'
          ? [...lines, added!]
          : change.kind === 'edit'
            ? lines.map((line, index) =>
                index === change.index ? { ...line, 'aci.text': change.text.trim() } : line,
              )
            : lines.filter((_, index) => index !== change.index);
      await saveRequirementVersion(
        requirementId,
        version,
        data.title ?? '',
        {
          ...toFieldValues(
            {
              title: data.title ?? '',
              kind: kind!,
              areaId: group!,
              status: status!,
              solution: values['req.solution'] ?? '',
              memo: values['req.memo'] ?? '',
            },
            values,
          ),
          aci_lines: nextLines,
        },
        lineKey.current,
      );
      lineKey.current = null;
      lineForm.reset();
      setLineEditing(null);
      setLineRemoving(null);
      reload();
    } catch (error) {
      if (error instanceof HttpError && error.status !== 0) {
        lineKey.current = null;
      }
      if (change.kind !== 'remove') {
        applyFormErrors(error, lineForm.setError, {
          ['/field_values/aci_lines/' +
          (change.kind === 'edit' ? change.index : lines.length) +
          '/aci.text']: 'text',
        });
      }
      setLineFailure(
        error instanceof HttpError && problemShape(error) === 'stale-version'
          ? t('req.edit.stale')
          : t(approved ? 'req.propose.failed' : 'req.edit.failed'),
      );
    } finally {
      setLineBusy(false);
    }
  };
  const onAddLine = lineForm.handleSubmit(({ text, reason }) =>
    submitLine(
      lineEditing === null ? { kind: 'add', text } : { kind: 'edit', index: lineEditing, text },
      reason,
    ),
  );
  const lineWriting = !viewing && canWrite && !data.trashed_at;
  const trashed = !!data.trashed_at;
  const onRestore = async () => {
    setRestoring(true);
    setTrashNote(null);
    try {
      await restoreRecord(requirementId, version);
      await trashRefresh();
      setTrashNote({ ok: true, text: t('trash.restored') });
      reload();
    } catch (error) {
      setTrashNote({
        ok: false,
        text: error instanceof HttpError && error.detail ? error.detail : t('trash.restore.failed'),
      });
    } finally {
      setRestoring(false);
    }
  };

  return (
    <div data-screen-id="PG-REQ-03">
      <p className="mb-2 text-md">
        <Link
          data-design-id="PG-REQ-03:parent"
          to={`/projects/${encodeURIComponent(projectId)}/requirements`}
          className="rounded-sm text-text-link underline"
        >
          {t('page.requirements.title')}
        </Link>
      </p>
      <PageHead
        titleDesignId="PG-REQ-03:title"
        title={`${data.no ?? ''} ${data.title ?? ''}`.trim()}
        actions={
          trashed ? (
            canWrite ? (
              <Button variant="primary" busy={restoring} onClick={() => void onRestore()}>
                {t('trash.restore')}
              </Button>
            ) : null
          ) : viewing ? (
            <>
              <span className="text-md text-text-muted">
                {t('req.detail.pastNote', { version })}
              </span>
              <Button variant="primary" onClick={() => showVersion(undefined)}>
                {t('req.detail.toLatest')}
              </Button>
            </>
          ) : approved ? (
            <>
              <span className="text-md text-text-muted">{t('req.detail.approvedNote')}</span>
              {canWrite ? (
                <Button
                  data-design-id="PG-REQ-03:b-cr"
                  variant="primary"
                  onClick={() => {
                    setNewChild(false);
                    setEditing(true);
                  }}
                >
                  {t('req.propose')}
                </Button>
              ) : null}
            </>
          ) : (
            <>
              <ApprovalRequestAction
                projectId={projectId}
                recordId={requirementId}
                kind="요구"
                version={version}
                approved={approved}
              />
              {canWrite ? (
                <Button
                  data-design-id="PG-REQ-03:b-edit"
                  onClick={() => {
                    setNewChild(false);
                    setEditing(true);
                  }}
                >
                  {t('req.detail.edit')}
                </Button>
              ) : null}
              {canWrite && data.approved_version == null ? (
                <Button
                  variant="danger"
                  disabled={trashing}
                  onClick={() => {
                    setTrashNote(null);
                    setTrashing(true);
                  }}
                >
                  {t('trash.delete')}
                </Button>
              ) : canWrite ? (
                <span className="text-md text-text-muted">{t('trash.delete.approved')}</span>
              ) : null}
              {canApprove ? (
                <Button
                  data-design-id="PG-REQ-03:b-ok"
                  variant="primary"
                  busy={approving}
                  busyLabel={t('req.approve.busy')}
                  onClick={() => void onApprove()}
                >
                  {t('req.approve')}
                </Button>
              ) : permissions.data ? (
                <span className="text-md text-text-muted" data-field-id="approve-why">
                  {t('req.approve.noRole')}
                </span>
              ) : null}
            </>
          )
        }
      />
      {trashed ? (
        <p
          role="note"
          className="mb-3 rounded-card border border-tone-warning-border bg-tone-warning-bg px-4 py-3 text-md text-tone-warning-fg"
        >
          {t('trash.detail.note', { when: when(data.trashed_at) })}
        </p>
      ) : null}
      {trashNote ? (
        <p
          role={trashNote.ok ? 'status' : 'alert'}
          className={'mb-3 ' + (trashNote.ok ? 'text-tone-success-fg' : 'text-tone-danger-fg')}
        >
          {trashNote.text}
        </p>
      ) : null}
      {trashing && !trashed ? (
        <div className="mb-3">
          <TrashConfirm
            projectId={projectId}
            targets={[{ id: requirementId, no: data.no, title: data.title ?? '', version }]}
            onCancel={() => setTrashing(false)}
            onDone={(results) => {
              setTrashing(false);
              const summary = trashSummary(results);
              setTrashNote(
                summary.failed
                  ? { ok: false, text: summary.failed }
                  : { ok: true, text: summary.done ?? '' },
              );
              reload();
            }}
          />
        </div>
      ) : null}
      {fromRequest && !viewing ? (
        <p role="status" className="mb-2 text-md text-text-muted" data-field-id="from-request">
          {boundRequest
            ? t('req.approve.fromRequest', {
                who: personLabel(people, fromRequest.requester_id),
                when: requestedWhen(fromRequest.at),
                version: fromRequest.target_version,
              })
            : t('req.approve.requestStale')}
        </p>
      ) : null}
      {approveNote ? (
        <p
          role={approveNote.ok ? 'status' : 'alert'}
          className={approveNote.ok ? 'mb-2 text-tone-success-fg' : 'mb-2 text-tone-danger-fg'}
        >
          {approveNote.text}
        </p>
      ) : null}
      <p className="mb-4 flex flex-wrap gap-3 text-md text-text-muted">
        <span>{t('req.detail.state', { state: data.state })}</span>
        <span>{t('req.detail.version', { version })}</span>
        <SelectField
          data-design-id="PG-REQ-03:ver"
          label={t('req.detail.viewVersion')}
          value={String(version)}
          onChange={(event) => {
            const value = Number(event.target.value);
            showVersion(value === latestVersion ? undefined : value);
          }}
        >
          {Array.from({ length: latestVersion }, (_, index) => latestVersion - index).map(
            (value) => (
              <option key={value} value={value}>
                {value === latestVersion
                  ? t('req.detail.version.latest', { version: value })
                  : t('req.detail.version.option', { version: value })}
              </option>
            ),
          )}
        </SelectField>
        {!viewing ? (
          <span data-design-id="PG-REQ-03:owner">
            <AssignmentField projectId={projectId} recordId={requirementId} />
          </span>
        ) : null}
        {rechecks.open !== undefined ? (
          // 누르면 변경 관리의 재확인 대상을 이 요구로 거른 채 연다 — 닫는 곳은 거기다
          <Link
            data-design-id="PG-REQ-03:n-re"
            to={`/projects/${encodeURIComponent(projectId)}/rechecks?target_id=${encodeURIComponent(requirementId)}`}
            className={
              'underline ' + (rechecks.open > 0 ? 'text-tone-warning-fg' : 'text-text-link')
            }
          >
            {t('req.detail.openRechecks', { n: rechecks.open })}
          </Link>
        ) : null}
        {data.approved_version ? (
          <span>{t('req.detail.approvedVersion', { version: data.approved_version })}</span>
        ) : null}
        <span>{when(data.record_version_at)}</span>
      </p>
      <div data-design-id="PG-REQ-03:tabs">
        <Tabs
          label={t('req.detail.tabs')}
          items={DETAIL_TABS.map((item) => ({
            id: item.id,
            label: t(item.label),
            count: item.id === 'criteria' ? lines.length : undefined,
          }))}
          value={tab}
          onChange={setTab}
        >
          <div className="body-split">
            <div className="split-pair">
              <div className="w-full min-w-0 flex-1">
                {tab === 'body' ? (
                  <Section title={t('req.detail.spec')}>
                    <dl>
                      <Row
                        designId="PG-REQ-03:kind"
                        label={t('req.field.kind')}
                        value={values['req.class'] ?? '미정 — 분류를 아직 정하지 않은 요구'}
                      />
                      <Row
                        designId="PG-REQ-03:area"
                        label="기능 영역"
                        value={
                          areas.data?.find((area) => area.id === values['req.group'])?.title ??
                          values['req.group'] ??
                          '미정'
                        }
                      />
                      <Row
                        designId="PG-REQ-03:order"
                        label="순서"
                        value={String(values['req.order'] ?? '')}
                      />
                      <Row
                        designId="PG-REQ-03:rarea"
                        label="적용 분야"
                        value={(values['rqa.area'] ?? []).join(' · ') || '없음 — 고른 분야가 없다'}
                      />
                      <Row
                        designId="PG-REQ-03:drv"
                        label="아키텍처 대상"
                        value={
                          values['req.driver'] === undefined
                            ? '미확인 — 이 버전에는 지정 값이 없다'
                            : values['req.driver']
                              ? '예'
                              : '아니오'
                        }
                      />
                      <Row
                        designId="PG-REQ-03:text"
                        label="설명"
                        value={data.description || '미정 — 아직 적지 않음'}
                      />
                      <Row
                        designId="PG-REQ-03:solve"
                        label={t('req.field.solution')}
                        value={
                          values['req.solution'] || '해당 없음 — 적지 않은 요구는 실현으로 갈음한다'
                        }
                      />
                      <Row
                        designId="PG-REQ-03:note"
                        label={t('req.field.memo')}
                        value={values['req.memo'] || '해당 없음 — 덧붙인 말이 없음'}
                      />
                    </dl>
                    {data.git_link && /^https?:\/\//i.test(data.git_link) ? (
                      <a
                        data-design-id="PG-REQ-03:git"
                        href={data.git_link}
                        className="mt-3 inline-block rounded-sm text-text-link underline"
                        rel="noreferrer"
                        target="_blank"
                      >
                        바깥 링크
                      </a>
                    ) : null}
                  </Section>
                ) : null}
                {tab === 'family' ? (
                  <RequirementFamily
                    key={requirementId}
                    projectId={projectId}
                    recordId={requirementId}
                    everApproved={data.approved_version !== undefined}
                    onNewChild={() => {
                      setEditing(false);
                      setNewChild(true);
                    }}
                  />
                ) : null}
                {tab === 'criteria' ? (
                  <Section title={t('req.detail.criteria')}>
                    <p className="mb-3 text-md text-text-muted" data-design-id="PG-REQ-03:n-lines">
                      수용 기준{' '}
                      {lines.filter((line) => line['aci.line_kind'] === '수용 기준').length} · 업무
                      규칙 {lines.filter((line) => line['aci.line_kind'] === '업무 규칙').length}
                    </p>
                    {(['수용 기준', '업무 규칙'] as const).map((kind) => (
                      <div
                        key={kind}
                        className="mb-4"
                        data-design-id={
                          kind === '수용 기준' ? 'PG-REQ-03:t-ac' : 'PG-REQ-03:t-rule'
                        }
                      >
                        <h3 className="mb-2 font-semibold text-text-strong">{kind}</h3>
                        <DataTable
                          label={kind}
                          columns={[
                            {
                              key: 'no',
                              header: '번호',
                              cell: (line) => (
                                <span className="font-mono">{line['aci.line_no']}</span>
                              ),
                            },
                            { key: 'text', header: '내용', cell: (line) => line['aci.text'] },
                            ...(kind === '수용 기준'
                              ? [
                                  {
                                    key: 'verify',
                                    header: '검증 방법',
                                    cell: (line: CriteriaLine) =>
                                      line.verify_methods?.join(' · ') || '미정',
                                  },
                                ]
                              : []),
                            ...(lineWriting
                              ? [
                                  {
                                    key: 'edit',
                                    header: '편집',
                                    cell: (line: CriteriaLine) => (
                                      <span className="flex gap-1">
                                        <Button
                                          aria-label={`${kind} ${line['aci.line_no']} 편집`}
                                          onClick={() => {
                                            setLineRemoving(null);
                                            setLineEditing(lines.indexOf(line));
                                            setLineKind(kind);
                                            lineForm.setValue('text', line['aci.text']);
                                          }}
                                        >
                                          편집
                                        </Button>
                                        <Button
                                          variant="text"
                                          aria-label={`${kind} ${line['aci.line_no']} 빼기`}
                                          onClick={() => {
                                            setLineEditing(null);
                                            setLineRemoving(lines.indexOf(line));
                                          }}
                                        >
                                          빼기
                                        </Button>
                                      </span>
                                    ),
                                  },
                                ]
                              : []),
                          ]}
                          rows={lines.filter((line) => line['aci.line_kind'] === kind)}
                          rowKey={(line) => String(line.line_id ?? line['aci.line_no'])}
                          emptyText={
                            kind === '수용 기준'
                              ? '수용 기준이 없습니다 — 수용 기준 더하기'
                              : '업무 규칙이 없습니다 — 업무 규칙 더하기'
                          }
                        />
                      </div>
                    ))}
                    {lineWriting && lineRemoving !== null && lines[lineRemoving] ? (
                      <div
                        role="group"
                        aria-label="줄 빼기 확인"
                        className="mt-3 flex flex-col gap-2 rounded-card border border-tone-warning-border bg-tone-warning-bg p-3"
                      >
                        <p className="text-md text-text-strong">
                          {approved
                            ? `${lines[lineRemoving]['aci.line_kind']} ${lines[lineRemoving]['aci.line_no']}을(를) 빼는 변경 요청을 올립니다 — 승인되기 전에는 승인본에 그대로 남습니다`
                            : `${lines[lineRemoving]['aci.line_kind']} ${lines[lineRemoving]['aci.line_no']}을(를) 뺀 새 버전을 저장합니다 — 지난 버전에는 남습니다`}
                        </p>
                        <p className="text-md text-text-muted">{lines[lineRemoving]['aci.text']}</p>
                        {approved ? (
                          <TextField
                            label={t('req.propose.reason')}
                            optional
                            autoComplete="off"
                            {...lineForm.register('reason')}
                          />
                        ) : null}
                        {lineFailure ? (
                          <p role="alert" className="text-tone-danger-fg">
                            {lineFailure}
                          </p>
                        ) : null}
                        <div className="flex gap-2">
                          <Button
                            variant="danger"
                            busy={lineBusy}
                            busyLabel={t('req.edit.busy')}
                            onClick={() =>
                              void submitLine(
                                { kind: 'remove', index: lineRemoving },
                                lineForm.getValues('reason'),
                              )
                            }
                          >
                            {approved ? '빼는 변경 요청 올리기' : '빼고 저장'}
                          </Button>
                          <Button disabled={lineBusy} onClick={() => setLineRemoving(null)}>
                            {t('common.cancel')}
                          </Button>
                        </div>
                      </div>
                    ) : null}
                    {!lineWriting || lineRemoving !== null ? null : (
                      <form
                        noValidate
                        onSubmit={(event) => void onAddLine(event)}
                        className="mt-3 flex flex-col gap-2"
                      >
                        {lineFailure ? (
                          <p role="alert" className="text-tone-danger-fg">
                            {lineFailure}
                          </p>
                        ) : null}
                        <div className="flex gap-2">
                          <Button
                            data-design-id="PG-REQ-03:b-add"
                            aria-pressed={lineKind === '수용 기준'}
                            onClick={() => {
                              setLineKind('수용 기준');
                              setLineEditing(null);
                              lineForm.reset();
                            }}
                          >
                            수용 기준 더하기
                          </Button>
                          <Button
                            data-design-id="PG-REQ-03:b-addrule"
                            aria-pressed={lineKind === '업무 규칙'}
                            onClick={() => {
                              setLineKind('업무 규칙');
                              setLineEditing(null);
                              lineForm.reset();
                            }}
                          >
                            업무 규칙 더하기
                          </Button>
                        </div>
                        <TextField
                          label={
                            lineKind === '업무 규칙' ? '새 업무 규칙 줄' : t('req.criteria.new')
                          }
                          autoComplete="off"
                          error={lineForm.formState.errors.text?.message}
                          action={
                            <Button
                              type="submit"
                              className="h-10"
                              busy={lineBusy}
                              busyLabel={t('req.edit.busy')}
                            >
                              {approved
                                ? t('req.propose')
                                : lineEditing === null
                                  ? lineKind === '수용 기준'
                                    ? '수용 기준 저장'
                                    : '업무 규칙 저장'
                                  : '줄 저장'}
                            </Button>
                          }
                          {...lineForm.register('text', {
                            validate: (value) =>
                              value.trim().length > 0 || t('req.criteria.required'),
                          })}
                        />
                        {approved ? (
                          <>
                            <TextField
                              label={t('req.propose.reason')}
                              optional
                              autoComplete="off"
                              {...lineForm.register('reason')}
                            />
                            <p className="text-md text-text-muted">
                              승인된 요구라 줄을 바로 저장하지 않고 변경 요청으로 올립니다 —
                              승인되기 전에는 승인본이 그대로입니다
                            </p>
                          </>
                        ) : null}
                      </form>
                    )}
                  </Section>
                ) : null}
                {tab === 'history' ? (
                  <RecordHistoryPanel
                    projectId={projectId}
                    key={requirementId}
                    recordId={requirementId}
                    kind="요구"
                  />
                ) : null}
                {tab === 'trace' ? (
                  <TraceLinksPanel
                    key={requirementId}
                    projectId={projectId}
                    recordId={requirementId}
                  />
                ) : null}
              </div>
              {newChild && !editing && !viewing && canWrite ? (
                <RequirementEditor
                  projectId={projectId}
                  editing={null}
                  initialAreaId={values['req.group'] ?? ''}
                  parent={{
                    id: requirementId,
                    no: data.no ?? '',
                    title: data.title ?? '',
                    version,
                  }}
                  onClose={() => setNewChild(false)}
                  onSaved={(childId) => {
                    setNewChild(false);
                    reload();
                    void navigate(
                      `/projects/${encodeURIComponent(projectId)}/requirements/${encodeURIComponent(childId)}`,
                    );
                  }}
                />
              ) : null}
              {editing && !viewing && canWrite && !again.loading ? (
                <RequirementEditor
                  key={again.value ? 'again' : 'plain'}
                  projectId={projectId}
                  propose={approved}
                  proposal={
                    approved && again.value
                      ? {
                          values: again.value.values,
                          note: again.value.skipped
                            ? t('req.again.noteSkipped', { n: again.value.skipped })
                            : t('req.again.note'),
                        }
                      : approved && again.failed
                        ? { values: {}, note: t('req.again.failed') }
                        : undefined
                  }
                  editing={{
                    id: requirementId,
                    no: data.no ?? '',
                    version,
                    title: data.title ?? '',
                    fieldValues: values,
                    gitLink: data.git_link,
                    description: data.description,
                  }}
                  onClose={() => setEditing(false)}
                  onSaved={(savedId) => {
                    setEditing(false);
                    if (approved) {
                      // 올린 변경 요청의 상세로 — 거기서 견주어 보고 승인한다
                      void navigate(`/projects/${projectId}/changes/${savedId}`);
                    } else {
                      reload();
                    }
                  }}
                />
              ) : null}
            </div>
          </div>
        </Tabs>
      </div>
    </div>
  );
}
