import { useQuery } from '@tanstack/react-query';
import { useId, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { areaQueryKey, listAreas } from '../model/areas';
import type { FieldValuesReq } from '../../../shared/api/generated/types.gen';
import { HttpError } from '../../../shared/api/http-error';
import { problemShape } from '../../../shared/api/problem-display';
import { t } from '../../../shared/i18n/t';
import { Button } from '../../../shared/ui/base/button';
import { TextField } from '../../../shared/ui/base/field';
import { Icon } from '../../../shared/ui/icon/icon';
import { diffFields, proposeChange } from '../../change';
import {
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
  initialAreaId = '',
  propose = false,
  onClose,
  onSaved,
}: {
  projectId: string;
  editing: EditingRequirement | null;
  initialAreaId?: string;
  /** 승인된 요구일 때 — 직접 고치지 않고 바뀌는 칸을 변경 요청으로 올린다 */
  propose?: boolean;
  onClose: () => void;
  onSaved: (recordId: string) => void;
}) {
  const areas = useQuery({
    queryKey: areaQueryKey(projectId),
    queryFn: () => listAreas(projectId),
  });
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
      reason: '',
    },
  });
  const { register, formState } = form;
  const errors = formState.errors;
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const requestKey = useRef<string | null>(null);
  const ids = { kind: useId(), area: useId(), status: useId(), solution: useId() };

  const onSave = form.handleSubmit(async ({ reason, ...draft }) => {
    setBusy(true);
    setFailure(null);
    requestKey.current ??= crypto.randomUUID();
    try {
      if (editing && propose) {
        const changes = diffFields(
          { title: editing.title, ...before },
          { title: draft.title.trim(), ...toFieldValues(draft, before) },
        );
        if (changes.length === 0) {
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
            ? t(propose ? 'req.propose.forbidden' : 'req.edit.forbidden')
            : t(propose ? 'req.propose.failed' : 'req.edit.failed'),
      );
    } finally {
      setBusy(false);
    }
  });

  return (
    <aside
      aria-label={t(
        propose ? 'req.propose.title' : editing ? 'req.edit.title.edit' : 'req.edit.title.new',
      )}
      className="w-full shrink-0 rounded-card border border-surface-border bg-surface-raised p-4 desktop:w-84"
    >
      <form noValidate onSubmit={(event) => void onSave(event)} className="flex flex-col gap-3">
        <h2 className="text-xl font-bold text-text-strong">
          {t(
            propose ? 'req.propose.title' : editing ? 'req.edit.title.edit' : 'req.edit.title.new',
          )}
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
            {(areas.data ?? []).map((area) => (
              <option key={area.id} value={area.id}>
                {area.title ?? area.no}
              </option>
            ))}
          </select>
          {areas.isError ? (
            <p role="alert" className="text-tone-danger-fg">
              {t('area.loadFailed')}{' '}
              <Button onClick={() => void areas.refetch()}>{t('common.retry')}</Button>
            </p>
          ) : null}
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
        {propose ? (
          <TextField
            label={t('req.propose.reason')}
            optional
            autoComplete="off"
            {...register('reason')}
          />
        ) : null}
        <div className="mt-2 flex justify-end gap-2">
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" variant="primary" busy={busy} busyLabel={t('req.edit.busy')}>
            {t(propose ? 'req.propose.submit' : 'req.edit.save')}
          </Button>
        </div>
      </form>
    </aside>
  );
}
