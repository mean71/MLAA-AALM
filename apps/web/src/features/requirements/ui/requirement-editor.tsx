import { useQuery } from '@tanstack/react-query';
import { useId, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { getProjectsProjectIdRequirementAreasOptions } from '../../../shared/api/generated/@tanstack/react-query.gen';
import type { FieldValuesReq } from '../../../shared/api/generated/types.gen';
import { HttpError } from '../../../shared/api/http-error';
import { problemShape } from '../../../shared/api/problem-display';
import { t } from '../../../shared/i18n/t';
import { Button } from '../../../shared/ui/base/button';
import { TextField } from '../../../shared/ui/base/field';
import { Icon } from '../../../shared/ui/icon/icon';
import {
  COMMON_AREA,
  createRequirement,
  saveRequirementVersion,
  toFieldValues,
  type RequirementDraft,
} from '../model/requirements';

/** 편집할 요구 — 없으면 새로 만든다 */
export interface EditingRequirement {
  id: string;
  no: string;
  version: number;
  title: string;
  fieldValues: Partial<FieldValuesReq>;
}

function Label({ htmlFor, children }: { htmlFor?: string; children: string }) {
  return (
    <label htmlFor={htmlFor} className="text-md font-semibold text-text-strong">
      {children}
    </label>
  );
}

/**
 * 요구 만들기 · 편집 — 연 화면 옆에 붙는 패널이다(그 화면을 덮지 않는다).
 * 저장하면 덮어쓰지 않고 새 버전이 된다. 번호는 시스템이 매긴다.
 */
export function RequirementEditor({
  projectId,
  editing,
  onClose,
  onSaved,
}: {
  projectId: string;
  editing: EditingRequirement | null;
  onClose: () => void;
  onSaved: (recordId: string) => void;
}) {
  const areas = useQuery(
    getProjectsProjectIdRequirementAreasOptions({ path: { project_id: projectId } }),
  );
  const before = editing?.fieldValues ?? {};
  const form = useForm<RequirementDraft>({
    mode: 'onBlur',
    defaultValues: {
      title: editing?.title ?? '',
      kind: before['req.class'] ?? '기능',
      areaId: before['req.group'] ?? '',
      status: before['req.status'] ?? '후보',
      solution: before['req.solution'] ?? '',
      memo: before['req.memo'] ?? '',
    },
  });
  const { register, formState } = form;
  const errors = formState.errors;
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const requestKey = useRef<string | null>(null);
  const ids = { kind: useId(), area: useId(), status: useId(), solution: useId() };

  const onSave = form.handleSubmit(async (draft) => {
    setBusy(true);
    setFailure(null);
    requestKey.current ??= crypto.randomUUID();
    try {
      if (editing) {
        await saveRequirementVersion(
          editing.id,
          editing.version,
          draft.title,
          toFieldValues(draft, before),
          requestKey.current,
        );
        onSaved(editing.id);
      } else {
        onSaved(await createRequirement(projectId, draft, requestKey.current));
      }
    } catch (error) {
      if (error instanceof HttpError && error.status !== 0) {
        requestKey.current = null;
      }
      const shape = error instanceof HttpError ? problemShape(error) : null;
      setFailure(
        shape === 'stale-version'
          ? t('req.edit.stale')
          : shape === 'action-blocked'
            ? t('req.edit.forbidden')
            : t('req.edit.failed'),
      );
    } finally {
      setBusy(false);
    }
  });

  return (
    <aside
      aria-label={t(editing ? 'req.edit.title.edit' : 'req.edit.title.new')}
      className="w-full shrink-0 rounded-card border border-surface-border bg-surface-raised p-4 desktop:w-84"
    >
      <form noValidate onSubmit={(event) => void onSave(event)} className="flex flex-col gap-3">
        <h2 className="text-xl font-bold text-text-strong">
          {t(editing ? 'req.edit.title.edit' : 'req.edit.title.new')}
        </h2>
        <p className="font-mono text-md text-text-subtle">
          {editing ? editing.no : t('req.edit.no.pending')}
        </p>
        {failure ? (
          <p role="alert" className="flex items-center gap-2 text-tone-danger-fg">
            <Icon name="alert" size="sm" />
            {failure}
          </p>
        ) : null}
        <TextField
          label={t('req.field.name')}
          autoComplete="off"
          error={errors.title?.message}
          {...register('title', {
            validate: (value) => value.trim().length > 0 || t('req.field.name.required'),
          })}
        />
        <fieldset className="flex flex-col gap-1">
          <legend id={ids.kind} className="text-md font-semibold text-text-strong">
            {t('req.field.kind')}
          </legend>
          <div className="flex gap-4" role="radiogroup" aria-labelledby={ids.kind}>
            {(['기능', '비기능'] as const).map((kind) => (
              <label key={kind} className="flex items-center gap-1 text-lg">
                <input type="radio" value={kind} className="checkbox" {...register('kind')} />
                {kind}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="flex flex-col gap-1">
          <Label htmlFor={ids.area}>{t('req.field.area')}</Label>
          <select
            id={ids.area}
            aria-invalid={errors.areaId ? true : undefined}
            className="input h-10 rounded-md border border-surface-border-strong bg-surface-raised px-2 text-text-strong"
            {...register('areaId', {
              validate: (value) => value !== '' || t('req.field.area.required'),
            })}
          >
            <option value="">{t('req.field.area.pick')}</option>
            {/* 기능 영역을 나누지 않았으면(또는 목록을 읽지 못하면) 요구는 「공통」에 든다 */}
            {(areas.data?.items ?? []).length === 0 ? (
              <option value={COMMON_AREA}>{COMMON_AREA}</option>
            ) : null}
            {(areas.data?.items ?? []).map((area) => (
              <option key={area.id} value={area.id}>
                {area.title ?? area.no}
              </option>
            ))}
          </select>
          {errors.areaId ? (
            <p role="alert" className="flex items-center gap-1 text-md text-tone-danger-fg">
              <Icon name="alert" size="sm" />
              {errors.areaId.message}
            </p>
          ) : null}
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor={ids.status}>{t('req.field.status')}</Label>
          <select
            id={ids.status}
            className="input h-10 rounded-md border border-surface-border-strong bg-surface-raised px-2 text-text-strong"
            {...register('status')}
          >
            {(['후보', '보류', '폐기'] as const).map((status) => (
              <option key={status} value={status}>
                {status}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor={ids.solution} className="text-md font-semibold text-text-strong">
            {t('req.field.solution')}
            <span className="ml-1 font-regular text-text-subtle">{t('field.optional')}</span>
          </label>
          <textarea
            id={ids.solution}
            rows={3}
            className="input rounded-md border border-surface-border-strong bg-surface-raised p-2 text-text-strong"
            {...register('solution')}
          />
        </div>
        <TextField label={t('req.field.memo')} optional autoComplete="off" {...register('memo')} />
        <div className="mt-2 flex justify-end gap-2">
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" variant="primary" busy={busy} busyLabel={t('req.edit.busy')}>
            {t('req.edit.save')}
          </Button>
        </div>
      </form>
    </aside>
  );
}
