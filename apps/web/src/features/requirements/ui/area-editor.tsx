import { useAreas } from '../api/areas';

import { useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { applyFormErrors } from '../../../shared/api/form-errors';
import { HttpError } from '../../../shared/api/http-error';
import { t } from '../../../shared/i18n/t';
import { Button } from '../../../shared/ui/base/button';
import { TextField } from '../../../shared/ui/base/field';
import { AREA_STATUSES, readAreaValues, type AreaDraft, type AreaItem } from '../model/areas';
import { createArea, saveArea } from '../api/areas';
import { problemShape } from '../../../shared/api/problem-display';
import { personLabel, useProjectPeople } from '../../../shared/api/use-project-people';
import { useProjectPermissions } from '../../../shared/api/use-project-permissions';
import { approveWithPasskey } from '../../foundation/auth';
import { useApprovalRequests } from '../api/approval-requests';
import { useRequirementRefresh } from '../api/refresh';
import { ApprovalRequestAction, requestedWhen } from './approval-request-action';
import { AssignmentField } from './assignment-field';
import { TrashConfirm, trashSummary } from './trash';

export function AreaEditor({
  projectId,
  editing = null,
  approvalRequestId = null,
  readOnly = false,
  onClose,
  onSaved,
}: {
  projectId: string;
  editing?: AreaItem | null;
  /** 쓰기 권한 없이 승인 권한만 있는 사람 — 칸을 읽기만 하고 저장 단추 없이 승인만 한다 */
  readOnly?: boolean;
  /** 결재할 일에서 연 승인 — 그 요청을 도전값에 함께 묶는다 */
  approvalRequestId?: string | null;
  onClose: () => void;
  onSaved: (id: string) => void;
}) {
  const areas = useAreas(projectId);
  const permissions = useProjectPermissions(projectId);
  const refresh = useRequirementRefresh(projectId, editing?.id);
  const requests = useApprovalRequests(projectId, 1, 100, !!approvalRequestId);
  const fromRequest = requests.data?.items.find((item) => item.id === approvalRequestId);
  const people = useProjectPeople(approvalRequestId ? projectId : undefined);
  const [approving, setApproving] = useState(false);
  const [approvedNow, setApprovedNow] = useState(false);
  const [approveNote, setApproveNote] = useState<{ ok: boolean; text: string } | null>(null);
  const before = editing ? readAreaValues(editing) : {};
  const form = useForm<AreaDraft>({
    defaultValues: {
      name: editing?.title ?? '',
      abbr: before['rg.abbr'] ?? '',
      order: before['rg.order'],
      status: before['rg.status'] ?? '후보',
    },
  });
  const {
    register,
    handleSubmit,
    formState: { errors, isDirty },
    watch,
  } = form;
  const common = editing?.is_common === true;
  const parent = before['rg.parent'];
  const status = watch('status');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const requestKey = useRef<string | null>(null);
  // 휴지통으로 옮기기 — 승인된 적이 없는 기능 영역만, 공통 기능 영역은 지우지 못한다
  const [trashing, setTrashing] = useState(false);
  const [trashFailure, setTrashFailure] = useState<string | null>(null);
  const canApprove =
    !permissions.isError && permissions.data?.actions.includes('P-BASELINE-CHANGE') === true;
  const approved = editing?.display_status === '승인' || approvedNow;
  // 요청이 지금 버전의 것일 때만 묶는다 — 지난 버전의 요청이면 바로 한 승인으로 다룬다
  const boundRequest =
    editing &&
    fromRequest?.target_id === editing.id &&
    fromRequest.target_version === editing.version
      ? fromRequest
      : undefined;
  // 승인 — 요구 상세의 승인과 같다: 지금 버전을 도전값에 묶고 패스키로 본인임을 다시 확인한다
  const approve = async () => {
    if (!editing) return;
    setApproving(true);
    setApproveNote(null);
    try {
      await approveWithPasskey({
        target_kind: '기록(종류 무관)',
        target_id: editing.id,
        target_version: editing.version,
        project_id: projectId,
        ...(boundRequest ? { approval_request_id: boundRequest.id } : {}),
      });
      setApprovedNow(true);
      setApproveNote({ ok: true, text: t('area.approve.done', { version: editing.version }) });
      void refresh();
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
  const save = handleSubmit(async (draft) => {
    setBusy(true);
    setFailure(null);
    requestKey.current ??= crypto.randomUUID();
    try {
      if (
        (areas.data ?? []).some(
          (area) => area.id !== editing?.id && area.title === draft.name.trim(),
        )
      ) {
        form.setError('name', { message: '이 프로젝트에서 쓰지 않은 이름을 적어 주세요' });
        return;
      }
      if (
        draft.abbr &&
        areas.data?.some(
          (area) =>
            area.id !== editing?.id &&
            readAreaValues(area)['rg.abbr']?.toLowerCase() === draft.abbr?.trim().toLowerCase(),
        )
      ) {
        form.setError('abbr', { message: '영문 두세 글자로, 쓰지 않은 약칭을 적어 주세요' });
        return;
      }
      if (editing) {
        await saveArea(editing, draft, requestKey.current);
        onSaved(editing.id);
      } else onSaved(await createArea(projectId, draft, requestKey.current));
    } catch (error) {
      applyFormErrors(error, form.setError, {
        '/title': 'name',
        '/field_values/rg.abbr': 'abbr',
        '/field_values/rg.order': 'order',
        '/field_values/rg.status': 'status',
      });
      if (error instanceof HttpError && error.status !== 0) requestKey.current = null;
      setFailure(
        error instanceof HttpError && error.status === 409
          ? '다른 사람이 먼저 고쳤습니다 — 새로 불러온 뒤 다시 저장하세요. 적은 값은 남아 있습니다'
          : error instanceof HttpError
            ? [
                error.detail ?? error.title,
                ...error.errors.map((item) => item.message),
                error.requestId ? t('common.requestId', { id: error.requestId }) : null,
              ]
                .filter(Boolean)
                .join(' · ')
            : t('area.failed'),
      );
    } finally {
      setBusy(false);
    }
  });
  return (
    <aside
      aria-label={readOnly ? '기능 영역 보기' : editing ? '기능 영역 편집' : t('area.new')}
      data-screen-id="PG-REQ-06-D1"
      className="w-full shrink-0 rounded-card border border-surface-border bg-surface-raised p-4"
    >
      <form noValidate onSubmit={(event) => void save(event)} className="flex flex-col gap-3">
        <h2 data-design-id="PG-REQ-06-D1:title" className="text-xl font-bold text-text-strong">
          {readOnly ? '기능 영역 보기' : editing ? '기능 영역 편집' : t('area.new')}
        </h2>
        <p data-design-id="PG-REQ-06-D1:help" className="text-md text-text-muted">
          ① 범위에 따로 넣고 뺄 수 있는 기능 묶음입니다 ② 요구가 두 영역에 걸치면 요구를 나누거나
          공통에 둡니다 ③ 기능 영역은 문서 상태(후보 · 승인 · 보류 · 폐기)를 가진 요구사항
          문서입니다
        </p>
        <p data-design-id="PG-REQ-06-D1:no" className="font-mono text-md text-text-subtle">
          {editing?.no ?? t('req.edit.no.pending')}
          {common ? <span className="ml-2 font-sans text-text-muted">공통 영역</span> : null}
        </p>
        {editing?.requirement_count !== undefined ? (
          <p data-design-id="PG-REQ-06-D1:n-req" className="text-md text-text-muted">
            {editing.requirement_count
              ? `이 영역의 요구 ${editing.requirement_count}개`
              : '요구가 없습니다'}
          </p>
        ) : null}
        {failure ? (
          <p role="alert" className="text-tone-danger-fg">
            {failure}
          </p>
        ) : null}
        <TextField
          data-design-id="PG-REQ-06-D1:name"
          label="이름"
          autoComplete="off"
          autoFocus={!common && !readOnly}
          readOnly={common || readOnly}
          hint={common ? '공통 영역의 이름은 바꿀 수 없습니다' : undefined}
          error={errors.name?.message}
          {...register('name', {
            validate: (value) => !!value.trim() || t('req.field.name.required'),
            maxLength: { value: 200, message: t('area.name.max') },
          })}
        />
        <TextField
          data-design-id="PG-REQ-06-D1:abbr"
          label="약칭"
          optional
          readOnly={readOnly}
          error={errors.abbr?.message}
          {...register('abbr', {
            validate: (value) =>
              !value ||
              /^[A-Za-z]{2,3}$/.test(value.trim()) ||
              '영문 두세 글자로, 쓰지 않은 약칭을 적어 주세요',
          })}
        />
        <div className="flex flex-col gap-1">
          <span className="text-lg text-text-default">상위 영역</span>
          <span className="text-md text-text-muted">
            {parent
              ? (areas.data?.find((area) => area.id === parent)?.title ?? parent) +
                ' — 기능 영역은 평면으로 둡니다. 있던 값은 그대로 남깁니다'
              : '범위 밖 — 기능 영역은 평면으로 둡니다'}
          </span>
        </div>
        {editing ? (
          <div data-design-id="PG-REQ-06-D1:owner" className="flex flex-col gap-1 text-lg">
            <AssignmentField projectId={projectId} recordId={editing.id} />
          </div>
        ) : null}
        {areas.isError ? (
          <p role="alert" className="text-tone-danger-fg">
            {t('area.loadFailed')}{' '}
            <Button onClick={() => void areas.refetch()}>{t('common.retry')}</Button>
          </p>
        ) : null}
        <TextField
          data-design-id="PG-REQ-06-D1:order"
          label="순서"
          type="number"
          min={1}
          optional
          readOnly={readOnly}
          error={errors.order?.message}
          {...register('order', {
            setValueAs: (value) => (value === '' ? undefined : Number(value)),
            validate: (value) =>
              value === undefined ||
              (Number.isInteger(value) && value >= 1) ||
              '1 이상의 수를 적어 주세요',
          })}
        />
        <fieldset
          data-design-id="PG-REQ-06-D1:state"
          className="flex flex-col gap-1"
          aria-describedby="area-status-hint"
        >
          <legend className="text-lg text-text-default">상태</legend>
          <div className="flex flex-wrap gap-4">
            {AREA_STATUSES.map((value) => (
              <label key={value} className="flex items-center gap-2 text-lg text-text-default">
                <input
                  type="radio"
                  value={value}
                  className="size-4"
                  disabled={readOnly || (common && value === '폐기')}
                  {...register('status')}
                />
                {value}
              </label>
            ))}
          </div>
          <span id="area-status-hint" className="text-md text-text-muted">
            {common ? '공통 영역은 폐기할 수 없습니다. ' : ''}
            {editing?.display_status === '승인' && status === editing.field_values?.['rg.status']
              ? '지금 버전은 승인되었습니다 — 승인은 사람 승인으로만 정해집니다'
              : '승인은 사람 승인으로만 정해집니다'}
          </span>
          {editing ? (
            <span data-design-id="PG-REQ-06-D1:b-req" className="contents">
              <ApprovalRequestAction
                projectId={projectId}
                recordId={editing.id}
                kind="요구사항 문서"
                version={editing.version}
                approved={approved}
              />
            </span>
          ) : null}
          {editing && fromRequest?.target_id === editing.id ? (
            <span role="status" className="text-md text-text-muted" data-field-id="from-request">
              {boundRequest
                ? t('req.approve.fromRequest', {
                    who: personLabel(people, fromRequest.requester_id),
                    when: requestedWhen(fromRequest.at),
                    version: fromRequest.target_version,
                  })
                : t('req.approve.requestStale')}
            </span>
          ) : null}
          {editing && canApprove && !approved ? (
            <span className="flex flex-wrap items-center gap-2" data-action-id="b-approve">
              <Button
                data-design-id="PG-REQ-06-D1:b-ok"
                variant="primary"
                busy={approving}
                busyLabel={t('req.approve.busy')}
                disabled={isDirty}
                onClick={() => void approve()}
              >
                {t('req.approve')}
              </Button>
              <span className="text-md text-text-muted">
                {isDirty ? t('area.approve.dirty') : t('area.approve.help')}
              </span>
            </span>
          ) : null}
          {approveNote ? (
            <span
              role={approveNote.ok ? 'status' : 'alert'}
              className={
                approveNote.ok ? 'text-md text-tone-success-fg' : 'text-md text-tone-danger-fg'
              }
            >
              {approveNote.text}
            </span>
          ) : null}
          {errors.status?.message ? (
            <span role="alert" className="text-md text-tone-danger-fg">
              {errors.status.message}
            </span>
          ) : null}
        </fieldset>
        {editing && !readOnly ? (
          common ? (
            <p className="text-md text-text-muted">{t('trash.delete.common')}</p>
          ) : editing.approved_version != null ? (
            <p className="text-md text-text-muted">{t('trash.area.approved')}</p>
          ) : trashing ? (
            <TrashConfirm
              projectId={projectId}
              blockedBy="요구"
              targets={[
                {
                  id: editing.id,
                  no: editing.no ?? '',
                  title: editing.title ?? '',
                  version: editing.version,
                },
              ]}
              onCancel={() => setTrashing(false)}
              onDone={(results) => {
                setTrashing(false);
                const summary = trashSummary(results);
                if (summary.failed) setTrashFailure(summary.failed);
                else {
                  void refresh();
                  onClose();
                }
              }}
            />
          ) : (
            <div>
              <Button
                variant="danger"
                onClick={() => {
                  setTrashFailure(null);
                  setTrashing(true);
                }}
              >
                {t('trash.delete')}
              </Button>
            </div>
          )
        ) : null}
        {trashFailure ? (
          <p role="alert" className="text-md text-tone-danger-fg">
            {trashFailure}
          </p>
        ) : null}
        <div className="flex justify-end gap-2">
          <Button
            data-design-id="PG-REQ-06-D1:b-cancel"
            disabled={busy}
            onClick={() => {
              if (!isDirty || window.confirm(t('area.discard'))) onClose();
            }}
          >
            {readOnly ? t('area.close') : t('common.cancel')}
          </Button>
          {readOnly ? null : (
            <Button
              data-design-id="PG-REQ-06-D1:b-save"
              type="submit"
              variant="primary"
              busy={busy}
              disabled={areas.isPending || areas.isError}
              busyLabel={t('req.edit.busy')}
            >
              {t('req.edit.save')}
            </Button>
          )}
        </div>
      </form>
    </aside>
  );
}
