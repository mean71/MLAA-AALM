import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { HttpError } from '../../../shared/api/http-error';
import { t } from '../../../shared/i18n/t';
import { Button } from '../../../shared/ui/base/button';
import { TextField } from '../../../shared/ui/base/field';
import { createArea } from '../model/areas';

export function AreaEditor({
  projectId,
  onClose,
  onSaved,
}: {
  projectId: string;
  onClose: () => void;
  onSaved: (id: string) => void;
}) {
  const {
    register,
    handleSubmit,
    getValues,
    formState: { errors },
  } = useForm<{ name: string }>({ defaultValues: { name: '' } });
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const save = handleSubmit(async ({ name }) => {
    setBusy(true);
    setFailure(null);
    try {
      onSaved(await createArea(projectId, name));
    } catch (error) {
      setFailure(
        error instanceof HttpError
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
      aria-label={t('area.new')}
      className="w-full shrink-0 rounded-card border border-surface-border bg-surface-raised p-4 desktop:w-84"
    >
      <form noValidate onSubmit={(event) => void save(event)} className="flex flex-col gap-3">
        <h2 className="text-xl font-bold text-text-strong">{t('area.new')}</h2>
        <p className="text-md text-text-muted">{t('area.help')}</p>
        <p className="font-mono text-md text-text-subtle">{t('req.edit.no.pending')}</p>
        {failure ? (
          <p role="alert" className="text-tone-danger-fg">
            {failure}
          </p>
        ) : null}
        <TextField
          label={t('req.field.name')}
          autoComplete="off"
          autoFocus
          error={errors.name?.message}
          {...register('name', {
            validate: (value) => value.trim().length > 0 || t('req.field.name.required'),
            maxLength: { value: 200, message: t('area.name.max') },
          })}
        />
        <div className="flex justify-end gap-2">
          <Button
            disabled={busy}
            onClick={() => {
              if (!getValues('name').trim() || window.confirm(t('area.discard'))) onClose();
            }}
          >
            {t('common.cancel')}
          </Button>
          <Button type="submit" variant="primary" busy={busy} busyLabel={t('req.edit.busy')}>
            {t('req.edit.save')}
          </Button>
        </div>
      </form>
    </aside>
  );
}
