import { useAreas } from '../api/areas';

import { useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import type { RecordView } from '../../../shared/api/generated/types.gen';
import { applyFormErrors } from '../../../shared/api/form-errors';
import { HttpError } from '../../../shared/api/http-error';
import { t } from '../../../shared/i18n/t';
import { Button } from '../../../shared/ui/base/button';
import { SelectField, TextField } from '../../../shared/ui/base/field';
import { areaAncestors, readAreaValues, type AreaDraft } from '../model/areas';
import { createArea, saveArea } from '../api/areas';

export function AreaEditor({
  projectId,
  editing = null,
  onClose,
  onSaved,
}: {
  projectId: string;
  editing?: RecordView | null;
  onClose: () => void;
  onSaved: (id: string) => void;
}) {
  const areas = useAreas(projectId);
  const before = editing ? readAreaValues(editing) : {};
  const form = useForm<AreaDraft>({
    defaultValues: {
      name: editing?.title ?? '',
      abbr: before['rg.abbr'] ?? '',
      parent: before['rg.parent'] ?? '',
      order: before['rg.order'],
    },
  });
  const {
    register,
    handleSubmit,
    formState: { errors, isDirty },
    watch,
  } = form;
  const parent = watch('parent') ?? '';
  const depth = areaAncestors(areas.data ?? [], parent).length + 1;
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const requestKey = useRef<string | null>(null);
  const save = handleSubmit(async (draft) => {
    setBusy(true);
    setFailure(null);
    requestKey.current ??= crypto.randomUUID();
    try {
      const siblings = (areas.data ?? []).filter(
        (area) =>
          area.id !== editing?.id &&
          (readAreaValues(area)['rg.parent'] ?? '') === (draft.parent ?? ''),
      );
      if (siblings.some((area) => area.title === draft.name.trim())) {
        form.setError('name', { message: '같은 위 마디 안에서 쓰지 않은 이름을 적어 주세요' });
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
      } else onSaved(await createArea(projectId, draft.name, draft));
    } catch (error) {
      applyFormErrors(error, form.setError, {
        '/title': 'name',
        '/field_values/rg.abbr': 'abbr',
        '/field_values/rg.parent': 'parent',
        '/field_values/rg.order': 'order',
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
      aria-label={editing ? '기능 영역 편집' : t('area.new')}
      data-screen-id="PG-REQ-06-D1"
      className="w-full shrink-0 rounded-card border border-surface-border bg-surface-raised p-4"
    >
      <form noValidate onSubmit={(event) => void save(event)} className="flex flex-col gap-3">
        <h2 className="text-xl font-bold text-text-strong">
          {editing ? '기능 영역 편집' : t('area.new')}
        </h2>
        <p className="text-md text-text-muted">
          ① 범위에 따로 넣고 뺄 수 있는 기능 묶음입니다 ② 두 마디에 걸치면 요구를 나누거나 공통에
          둡니다 ③ 마디는 요구가 아닙니다 — 승인 · 검수의 대상이 아닙니다
        </p>
        <p className="font-mono text-md text-text-subtle">
          {editing?.no ?? t('req.edit.no.pending')}
        </p>
        {failure ? (
          <p role="alert" className="text-tone-danger-fg">
            {failure}
          </p>
        ) : null}
        <TextField
          label="이름"
          autoComplete="off"
          autoFocus
          error={errors.name?.message}
          {...register('name', {
            validate: (value) => !!value.trim() || t('req.field.name.required'),
            maxLength: { value: 200, message: t('area.name.max') },
          })}
        />
        <TextField
          label="약칭"
          optional
          error={errors.abbr?.message}
          {...register('abbr', {
            validate: (value) =>
              !value ||
              /^[A-Za-z]{2,3}$/.test(value.trim()) ||
              '영문 두세 글자로, 쓰지 않은 약칭을 적어 주세요',
          })}
        />
        <SelectField
          label="상위 영역"
          optional
          error={errors.parent?.message}
          {...register('parent', {
            validate: (value) =>
              !editing ||
              !areaAncestors(areas.data ?? [], value ?? '').includes(editing.id) ||
              '이 마디나 그 아래 마디는 상위 영역으로 고를 수 없습니다',
          })}
        >
          <option value="">없음</option>
          {areas.data
            ?.filter(
              (area) => !editing || !areaAncestors(areas.data ?? [], area.id).includes(editing.id),
            )
            .map((area) => (
              <option key={area.id} value={area.id}>
                {area.title ?? area.no}
              </option>
            ))}
        </SelectField>
        {depth >= 4 ? (
          <p role="status" className="text-md text-tone-warning-fg">
            단이 깊습니다 — 묶음을 다시 보기를 권합니다
          </p>
        ) : null}
        {areas.isError ? (
          <p role="alert" className="text-tone-danger-fg">
            {t('area.loadFailed')}{' '}
            <Button onClick={() => void areas.refetch()}>{t('common.retry')}</Button>
          </p>
        ) : null}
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
        <div className="flex justify-end gap-2">
          <Button
            disabled={busy}
            onClick={() => {
              if (!isDirty || window.confirm(t('area.discard'))) onClose();
            }}
          >
            {t('common.cancel')}
          </Button>
          <Button
            type="submit"
            variant="primary"
            busy={busy}
            disabled={areas.isPending || areas.isError}
            busyLabel={t('req.edit.busy')}
          >
            {t('req.edit.save')}
          </Button>
        </div>
      </form>
    </aside>
  );
}
