import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useId, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router';
import {
  getRecordsRecordIdOptions,
  getRecordsRecordIdVersionsOptions,
} from '../../../shared/api/generated/@tanstack/react-query.gen';
import { approveWithPasskey } from '../../foundation/auth';
import { TraceLinksPanel } from '../../trace';
import { HttpError } from '../../../shared/api/http-error';
import { problemShape } from '../../../shared/api/problem-display';
import { t } from '../../../shared/i18n/t';
import { Button } from '../../../shared/ui/base/button';
import { TextField } from '../../../shared/ui/base/field';
import { Skeleton } from '../../../shared/ui/base/skeleton';
import { DataTable } from '../../../shared/ui/data-grid/data-table';
import { PageHead } from '../../../shared/ui/page-head/page-head';
import { ErrorState, NotFoundState } from '../../../shared/ui/state/state-panel';
import {
  fieldValuesOf,
  isApprovedState,
  newCriteriaLine,
  readFieldValues,
  saveRequirementVersion,
  toFieldValues,
  type CriteriaLine,
} from '../model/requirements';
import { RequirementEditor } from './requirement-editor';

const DETAIL_TABS = [
  { id: 'body', label: 'req.detail.body' },
  { id: 'criteria', label: 'req.detail.criteria' },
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

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex gap-3 py-1 text-lg">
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
  const tabId = useId();
  const [tab, setTab] = useState<(typeof DETAIL_TABS)[number]['id']>('body');
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const record = useQuery(getRecordsRecordIdOptions({ path: { record_id: requirementId } }));
  const versions = useQuery({
    ...getRecordsRecordIdVersionsOptions({ path: { record_id: requirementId } }),
    enabled: tab === 'history',
  });
  const lineForm = useForm<{ text: string }>({ defaultValues: { text: '' } });
  const [lineBusy, setLineBusy] = useState(false);
  const [lineFailure, setLineFailure] = useState<string | null>(null);
  const lineKey = useRef<string | null>(null);
  const [approving, setApproving] = useState(false);
  const [approveNote, setApproveNote] = useState<{ ok: boolean; text: string } | null>(null);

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
  const reload = () => {
    void queryClient.invalidateQueries();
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

  const onAddLine = lineForm.handleSubmit(async ({ text }) => {
    const group = values['req.group'];
    const kind = values['req.class'];
    const status = values['req.status'];
    if (!group || !kind || !status) {
      setLineFailure(t('req.edit.failed'));
      return;
    }
    setLineBusy(true);
    setLineFailure(null);
    lineKey.current ??= crypto.randomUUID();
    try {
      const fieldValues = {
        ...toFieldValues(
          {
            title: data.title ?? '',
            kind,
            areaId: group,
            status,
            solution: values['req.solution'] ?? '',
            memo: values['req.memo'] ?? '',
          },
          values,
        ),
        aci_lines: [...lines, newCriteriaLine(text, lines)],
      };
      await saveRequirementVersion(
        requirementId,
        version,
        data.title ?? '',
        fieldValues,
        lineKey.current,
      );
      lineKey.current = null;
      lineForm.reset();
      reload();
    } catch (error) {
      if (error instanceof HttpError && error.status !== 0) {
        lineKey.current = null;
      }
      setLineFailure(
        error instanceof HttpError && problemShape(error) === 'stale-version'
          ? t('req.edit.stale')
          : t('req.edit.failed'),
      );
    } finally {
      setLineBusy(false);
    }
  });

  return (
    <>
      <p className="mb-2 text-md">
        <Link
          to={`/projects/${encodeURIComponent(projectId)}/requirements`}
          className="rounded-sm text-text-link underline"
        >
          {t('page.requirements.title')}
        </Link>
      </p>
      <PageHead
        title={`${data.no ?? ''} ${data.title ?? ''}`.trim()}
        actions={
          approved ? (
            <>
              <span className="text-md text-text-muted">{t('req.detail.approvedNote')}</span>
              <Button variant="primary" onClick={() => setEditing(true)}>
                {t('req.propose')}
              </Button>
            </>
          ) : (
            <>
              <Button onClick={() => setEditing(true)}>{t('req.detail.edit')}</Button>
              <Button
                variant="primary"
                busy={approving}
                busyLabel={t('req.approve.busy')}
                onClick={() => void onApprove()}
              >
                {t('req.approve')}
              </Button>
            </>
          )
        }
      />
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
        {data.approved_version ? (
          <span>{t('req.detail.approvedVersion', { version: data.approved_version })}</span>
        ) : null}
        <span>{when(data.record_version_at)}</span>
      </p>
      <div
        role="tablist"
        aria-label={t('req.detail.tabs')}
        className="mb-4 flex border-b border-surface-border"
      >
        {DETAIL_TABS.map((item, index) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            id={tabId + '-' + item.id}
            aria-controls={tabId + '-panel'}
            aria-selected={tab === item.id}
            tabIndex={tab === item.id ? 0 : -1}
            className={
              tab === item.id
                ? 'border-b-2 border-brand-primary px-3 py-2 font-semibold text-text-strong'
                : 'px-3 py-2 text-text-muted'
            }
            onClick={() => setTab(item.id)}
            onKeyDown={(event) => {
              const next =
                event.key === 'ArrowRight'
                  ? (index + 1) % DETAIL_TABS.length
                  : event.key === 'ArrowLeft'
                    ? (index + DETAIL_TABS.length - 1) % DETAIL_TABS.length
                    : event.key === 'Home'
                      ? 0
                      : event.key === 'End'
                        ? DETAIL_TABS.length - 1
                        : null;
              if (next !== null) {
                event.preventDefault();
                setTab(DETAIL_TABS[next].id);
                document.getElementById(tabId + '-' + DETAIL_TABS[next].id)?.focus();
              }
            }}
          >
            {t(item.label)}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={tabId + '-panel'} aria-labelledby={tabId + '-' + tab} tabIndex={0}>
        <div className="flex flex-col items-start gap-4 desktop:flex-row">
          <div className="w-full min-w-0 flex-1">
            {tab === 'body' ? (
              <Section title={t('req.detail.spec')}>
                <dl>
                  <Row label={t('req.field.kind')} value={values['req.class'] ?? ''} />
                  <Row label={t('req.field.solution')} value={values['req.solution'] ?? ''} />
                  <Row label={t('req.field.memo')} value={values['req.memo'] ?? ''} />
                </dl>
              </Section>
            ) : null}
            {tab === 'criteria' ? (
              <Section title={t('req.detail.criteria')}>
                <DataTable
                  label={t('req.detail.criteria')}
                  columns={[
                    {
                      key: 'no',
                      header: t('req.criteria.no'),
                      cell: (line) => <span className="font-mono">{line['aci.line_no']}</span>,
                    },
                    {
                      key: 'text',
                      header: t('req.criteria.text'),
                      cell: (line) => line['aci.text'],
                    },
                    {
                      key: 'kind',
                      header: t('req.criteria.kind'),
                      cell: (line) => line['aci.line_kind'],
                    },
                  ]}
                  rows={lines}
                  rowKey={(line) => `${line.line_id ?? ''}-${line['aci.line_no']}`}
                  emptyText={t('req.criteria.empty')}
                />
                {approved ? null : (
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
                    <TextField
                      label={t('req.criteria.new')}
                      autoComplete="off"
                      error={lineForm.formState.errors.text?.message}
                      action={
                        <Button
                          type="submit"
                          className="h-10"
                          busy={lineBusy}
                          busyLabel={t('req.edit.busy')}
                        >
                          {t('req.criteria.add')}
                        </Button>
                      }
                      {...lineForm.register('text', {
                        validate: (value) => value.trim().length > 0 || t('req.criteria.required'),
                      })}
                    />
                  </form>
                )}
              </Section>
            ) : null}
            {tab === 'history' ? (
              <Section title={t('req.detail.versions')}>
                <DataTable
                  label={t('req.detail.versions')}
                  columns={[
                    {
                      key: 'ver',
                      header: t('req.versions.ver'),
                      cell: (item) => (
                        <span className="font-mono">
                          {item.ver}
                          {item.approved ? (
                            <span className="ml-2 rounded-sm bg-tone-success-bg px-1 font-sans text-sm text-tone-success-fg">
                              {t('req.versions.approved')}
                            </span>
                          ) : null}
                        </span>
                      ),
                    },
                    {
                      key: 'at',
                      header: t('req.versions.at'),
                      cell: (item) => when(item.record_version_at),
                    },
                    {
                      key: 'origin',
                      header: t('req.versions.origin'),
                      cell: (item) => item.origin,
                    },
                  ]}
                  rows={versions.data ? (versions.data.items ?? []) : undefined}
                  rowKey={(item) => String(item.ver)}
                  emptyText={t('req.versions.empty')}
                />
              </Section>
            ) : null}
            {tab === 'trace' ? (
              <TraceLinksPanel key={requirementId} projectId={projectId} recordId={requirementId} />
            ) : null}
          </div>
          {editing ? (
            <RequirementEditor
              projectId={projectId}
              propose={approved}
              editing={{
                id: requirementId,
                no: data.no ?? '',
                version,
                title: data.title ?? '',
                fieldValues: values,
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
    </>
  );
}
