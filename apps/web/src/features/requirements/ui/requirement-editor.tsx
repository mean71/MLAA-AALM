import { readLatestRequirement } from '../api/requirements';
import { useAreas } from '../api/areas';

import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';

import type { FieldValuesReq } from '../../../shared/api/generated/types.gen';
import { applyFormErrors } from '../../../shared/api/form-errors';
import { HttpError } from '../../../shared/api/http-error';
import { problemShape } from '../../../shared/api/problem-display';
import { t } from '../../../shared/i18n/t';
import { Button } from '../../../shared/ui/base/button';
import { Checkbox, SelectField, TextareaField, TextField } from '../../../shared/ui/base/field';
import { DataTable } from '../../../shared/ui/data-grid/data-table';
import { diffFields, proposeChange } from '../../change';
import { toFieldValues, type RequirementDraft } from '../model/requirements';
import { createRequirement, saveRequirementVersion } from '../api/requirements';

export interface EditingRequirement {
  id: string;
  no: string;
  version: number;
  title: string;
  fieldValues: Partial<FieldValuesReq>;
  gitLink?: string;
}

/** 저장 전 비교와 충돌 때도 적은 값을 남기는 요구 편집 패널. */
export function RequirementEditor({
  projectId,
  editing,
  initialAreaId = '',
  propose = false,
  onClose,
  onSaved,
}: {
  projectId: string;
  editing: EditingRequirement | null;
  initialAreaId?: string;
  propose?: boolean;
  onClose: () => void;
  onSaved: (recordId: string) => void;
}) {
  const areas = useAreas(projectId);
  const before = editing?.fieldValues ?? {};
  const form = useForm<RequirementDraft & { reason: string }>({
    mode: 'onBlur',
    defaultValues: {
      title: editing?.title ?? '',
      kind: before['req.class'] ?? '기능',
      areaId: before['req.group'] ?? initialAreaId,
      status: before['req.status'] ?? '후보',
      solution: before['req.solution'] ?? '',
      memo: before['req.memo'] ?? '',
      order: before['req.order'],
      gitLink: editing?.gitLink ?? '',
      warnAck: false,
      reason: '',
    },
  });
  const { register, formState, watch } = form;
  const { errors, isDirty } = formState;
  const draft = watch();
  // 선택지가 늦게 도착해도 목차에서 넘긴 초기 선택을 잃지 않는다. 사용자가 바꾼 칸은 건드리지 않는다.
  useEffect(() => {
    if (
      !editing &&
      initialAreaId &&
      areas.data?.some((area) => area.id === initialAreaId) &&
      !form.getFieldState('areaId').isDirty
    ) {
      form.setValue('areaId', initialAreaId);
    }
  }, [areas.data, editing, form, initialAreaId]);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const [latest, setLatest] = useState<{ version: number; title: string } | null>(null);
  const [latestBusy, setLatestBusy] = useState(false);
  const requestKey = useRef<string | null>(null);
  const onSave = form.handleSubmit(async ({ reason, ...value }) => {
    setBusy(true);
    setFailure(null);
    setStale(false);
    requestKey.current ??= crypto.randomUUID();
    try {
      if (editing && propose) {
        const changes = diffFields(
          { title: editing.title, ...before },
          { title: value.title.trim(), ...toFieldValues(value, before) },
        );
        if (!changes.length) {
          setFailure(t('req.propose.nothing'));
          return;
        }
        onSaved(
          await proposeChange(
            projectId,
            { target_id: editing.id, seen_ver: editing.version, changes },
            reason,
            requestKey.current,
          ),
        );
      } else if (editing) {
        await saveRequirementVersion(
          editing.id,
          editing.version,
          value.title,
          toFieldValues(value, before),
          requestKey.current,
          {
            ...(value.gitLink !== (editing.gitLink ?? '')
              ? { git_link: value.gitLink?.trim() ?? '' }
              : {}),
            ...(value.warnAck ? { warn_ack: true } : {}),
          },
        );
        onSaved(editing.id);
      } else onSaved(await createRequirement(projectId, value, requestKey.current));
    } catch (error) {
      if (error instanceof HttpError && error.status !== 0) requestKey.current = null;
      const shape = error instanceof HttpError ? problemShape(error) : null;
      setStale(shape === 'stale-version');
      applyFormErrors(error, form.setError, {
        '/title': 'title',
        '/git_link': 'gitLink',
        '/field_values/req.class': 'kind',
        '/field_values/req.group': 'areaId',
        '/field_values/req.status': 'status',
        '/field_values/req.solution': 'solution',
        '/field_values/req.memo': 'memo',
        '/field_values/req.order': 'order',
        '/warn_ack': 'warnAck',
        '/reason': 'reason',
      });
      setFailure(
        shape === 'stale-version'
          ? t('req.edit.stale')
          : shape === 'action-blocked'
            ? t(propose ? 'req.propose.forbidden' : 'req.edit.forbidden')
            : t(propose ? 'req.propose.failed' : 'req.edit.failed'),
      );
    } finally {
      setBusy(false);
    }
  });
  const compare = editing
    ? [
        { label: '이름', before: editing.title, after: draft.title },
        { label: '분류', before: before['req.class'] ?? '', after: draft.kind },
        {
          label: '기능 영역',
          before:
            areas.data?.find((a) => a.id === before['req.group'])?.title ??
            before['req.group'] ??
            '',
          after: areas.data?.find((a) => a.id === draft.areaId)?.title ?? draft.areaId,
        },
        { label: '해결 방안', before: before['req.solution'] ?? '', after: draft.solution },
        { label: '비고', before: before['req.memo'] ?? '', after: draft.memo },
        {
          label: '순서',
          before: String(before['req.order'] ?? ''),
          after: String(draft.order ?? ''),
        },
        { label: '상태', before: before['req.status'] ?? '', after: draft.status },
      ].filter((row) => row.before !== row.after)
    : [];
  return (
    <aside
      aria-label={t(
        propose ? 'req.propose.title' : editing ? 'req.edit.title.edit' : 'req.edit.title.new',
      )}
      data-screen-id="PG-REQ-04"
      className="w-full shrink-0 rounded-card border border-surface-border bg-surface-raised p-4"
    >
      <form noValidate onSubmit={(e) => void onSave(e)} className="flex flex-col gap-3">
        <h2 className="text-xl font-bold text-text-strong">
          {t(
            propose ? 'req.propose.title' : editing ? 'req.edit.title.edit' : 'req.edit.title.new',
          )}
        </h2>
        <p className="font-mono text-md text-text-subtle">
          {editing ? editing.no : t('req.edit.no.pending')}
        </p>
        {failure ? (
          <p role="alert" className="text-tone-danger-fg">
            {failure}
          </p>
        ) : null}
        {stale && editing ? (
          <Button
            busy={latestBusy}
            onClick={() => {
              setLatestBusy(true);
              void readLatestRequirement(editing.id)
                .then(({ data }) => setLatest({ version: data.version, title: data.title ?? '' }))
                .catch(() => setFailure(t('req.edit.failed')))
                .finally(() => setLatestBusy(false));
            }}
          >
            새 버전 보기
          </Button>
        ) : null}
        {latest ? (
          <p role="status" className="text-md text-text-muted">
            새 버전 {latest.version}: {latest.title} — 적은 값은 그대로입니다. 취소 후 편집을 다시
            열어 새 버전에서 고쳐 주세요.
          </p>
        ) : null}
        <TextField
          label={t('req.field.name')}
          autoComplete="off"
          maxLength={200}
          error={errors.title?.message}
          {...register('title', {
            validate: (value) => !!value.trim() || t('req.field.name.required'),
          })}
        />
        <SelectField error={errors.kind?.message} label={t('req.field.kind')} {...register('kind')}>
          <option>기능</option>
          <option>비기능</option>
        </SelectField>
        <SelectField
          label={t('req.field.area')}
          error={errors.areaId?.message}
          {...register('areaId', { validate: (value) => !!value || t('req.field.area.required') })}
        >
          <option value="">{t('req.field.area.pick')}</option>
          {areas.data?.map((area) => (
            <option key={area.id} value={area.id}>
              {area.title ?? area.no}
            </option>
          ))}
        </SelectField>
        {areas.isError ? (
          <p role="alert" className="text-tone-danger-fg">
            {t('area.loadFailed')}{' '}
            <Button onClick={() => void areas.refetch()}>{t('common.retry')}</Button>
          </p>
        ) : null}
        <TextareaField
          label={t('req.field.solution')}
          error={errors.solution?.message}
          optional
          rows={3}
          {...register('solution')}
        />
        <TextareaField
          error={errors.memo?.message}
          label={t('req.field.memo')}
          optional
          rows={2}
          {...register('memo')}
        />
        <TextField
          label="순서"
          type="number"
          min={1}
          optional
          error={errors.order?.message}
          {...register('order', {
            setValueAs: (value) => (value === '' ? undefined : Number(value)),
            validate: (value) =>
              value === undefined ||
              (Number.isInteger(value) && value >= 1) ||
              '1 이상의 수를 적어 주세요',
          })}
        />
        <SelectField
          error={errors.status?.message}
          label={t('req.field.status')}
          {...register('status')}
        >
          {(['후보', '보류', '폐기'] as const).map((status) => (
            <option key={status}>{status}</option>
          ))}
        </SelectField>
        {!propose ? (
          <>
            <TextField
              label="바깥 링크"
              disabled
              hint="바깥 링크는 아직 저장할 수 없습니다"
              optional
              type="url"
              maxLength={2048}
              error={errors.gitLink?.message}
              {...register('gitLink', {
                validate: (value) => {
                  if (!value) return true;
                  try {
                    const url = new URL(value);
                    return (
                      ['http:', 'https:'].includes(url.protocol) || '주소 모양으로 적어 주세요'
                    );
                  } catch {
                    return '주소 모양으로 적어 주세요';
                  }
                },
              })}
            />
            <Checkbox
              disabled
              hint="경고 확인은 아직 사용할 수 없습니다"
              label="경로나 코드 조각이 들어 있어도 저장"
              {...register('warnAck')}
            />
          </>
        ) : null}
        {compare.length ? (
          <details open>
            <summary className="text-md font-semibold text-text-strong">작업 중 비교</summary>
            <DataTable
              label="작업 중 비교"
              columns={[
                { key: 'label', header: '칸', cell: (row) => row.label },
                { key: 'before', header: '저장된 값', cell: (row) => row.before || '해당 없음' },
                { key: 'after', header: '적은 값', cell: (row) => row.after || '해당 없음' },
              ]}
              rows={compare}
              rowKey={(row) => row.label}
              emptyText="바뀐 칸이 없습니다"
            />
          </details>
        ) : null}
        {propose ? (
          <TextField
            error={errors.reason?.message}
            label={t('req.propose.reason')}
            optional
            {...register('reason')}
          />
        ) : null}
        <div className="mt-2 flex justify-end gap-2">
          <Button
            disabled={busy}
            onClick={() => {
              if (!isDirty || window.confirm('적은 것을 버릴까요?')) onClose();
            }}
          >
            {t('common.cancel')}
          </Button>
          <Button type="submit" variant="primary" busy={busy} busyLabel={t('req.edit.busy')}>
            {t(propose ? 'req.propose.submit' : 'req.edit.save')}
          </Button>
        </div>
      </form>
    </aside>
  );
}
