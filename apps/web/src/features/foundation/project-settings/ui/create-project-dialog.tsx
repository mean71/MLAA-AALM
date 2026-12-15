import { createProject } from '../api/projects';
import { validProjectName } from '../model/project';
import { useEditGuard } from '../../../../shared/ui/edit-guard/edit-guard';
export { validProjectName } from '../model/project';
import { useRef, useState } from 'react';
import { useForm } from 'react-hook-form';

import { applyFormErrors } from '../../../../shared/api/form-errors';
import { HttpError } from '../../../../shared/api/http-error';
import { problemShape } from '../../../../shared/api/problem-display';

import { t } from '../../../../shared/i18n/t';
import { Button } from '../../../../shared/ui/base/button';
import { Dialog } from '../../../../shared/ui/base/dialog';
import { TextField } from '../../../../shared/ui/base/field';
import { Icon } from '../../../../shared/ui/icon/icon';

/**
 * 프로젝트 만들기 — 이름만 적어 만든다. 팀이나 권한 역할을 먼저 만들지 않아도 된다.
 * 만들면 그 프로젝트가 열린다.
 */
export function CreateProjectDialog({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (projectId: string) => void;
}) {
  const form = useForm<{ name: string }>({ mode: 'onBlur', defaultValues: { name: '' } });
  const guard = useEditGuard(form.formState.isDirty);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const requestKey = useRef<string | null>(null);

  const onSave = form.handleSubmit(async ({ name }) => {
    setBusy(true);
    setFailure(null);
    requestKey.current ??= crypto.randomUUID();
    try {
      const madeId = await createProject(name, requestKey.current);
      guard.release();
      onCreated(madeId);
    } catch (error) {
      if (error instanceof HttpError && error.status !== 0) {
        requestKey.current = null;
      }
      if (applyFormErrors(error, form.setError, { '/name': 'name' })) {
        setFailure(t('project.create.failed'));
      } else if (error instanceof HttpError && problemShape(error) === 'form-error') {
        // 같은 이름이 이미 있을 때를 포함해, 이름 칸 아래에 알린다
        form.setError('name', { message: t('project.create.name.rejected') });
      } else if (error instanceof HttpError && error.status === 403) {
        setFailure(t('project.create.forbidden'));
      } else {
        setFailure(t('project.create.failed'));
      }
    } finally {
      setBusy(false);
    }
  });

  return (
    <Dialog open title={t('project.create.title')} onClose={onClose}>
      <form noValidate onSubmit={(event) => void onSave(event)} className="flex flex-col gap-3">
        {failure ? (
          <p role="alert" className="flex items-center gap-2 text-tone-danger-fg">
            <Icon name="alert" size="sm" />
            {failure}
          </p>
        ) : null}
        <TextField
          label={t('project.create.name')}
          autoComplete="off"
          hint={t('project.create.name.hint')}
          error={form.formState.errors.name?.message}
          {...form.register('name', {
            validate: (value) => validProjectName(value) || t('project.create.name.required'),
          })}
        />
        <p className="text-md leading-body text-text-muted">{t('project.create.who')}</p>
        <div className="mt-3 flex flex-wrap justify-end gap-2">
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" variant="primary" busy={busy} busyLabel={t('project.create.busy')}>
            {t('project.create.submit')}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
