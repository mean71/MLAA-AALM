import { useQuery } from '@tanstack/react-query';
import { useId, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import {
  getOrgRolesOptions,
  getProjectsOptions,
} from '../../../../shared/api/generated/@tanstack/react-query.gen';
import { HttpError } from '../../../../shared/api/http-error';
import { t } from '../../../../shared/i18n/t';
import { Button } from '../../../../shared/ui/base/button';
import { Dialog } from '../../../../shared/ui/base/dialog';
import { Checkbox, TextField } from '../../../../shared/ui/base/field';
import { Icon } from '../../../../shared/ui/icon/icon';
import {
  issueAccount,
  roleOptions,
  validMemberEmail,
  validMemberName,
  validPhone,
} from '../model/accounts';

interface FormValues {
  name: string;
  email: string;
  phone: string;
  roleId: string;
  projectId: string;
  confirmed: boolean;
}

/** 고르는 칸 — 이름은 칸 위, 오류는 칸 아래 */
function SelectField({
  label,
  error,
  children,
  ...rest
}: React.SelectHTMLAttributes<HTMLSelectElement> & {
  label: string;
  error?: string;
  ref?: React.Ref<HTMLSelectElement>;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-md font-semibold text-text-strong">
        {label}
      </label>
      <select
        id={id}
        aria-invalid={error ? true : undefined}
        className="input h-10 rounded-md border border-surface-border-strong bg-surface-raised px-2 text-text-strong"
        {...rest}
      >
        {children}
      </select>
      {error ? (
        <p role="alert" className="flex items-center gap-1 text-md text-tone-danger-fg">
          <Icon name="alert" size="sm" />
          {error}
        </p>
      ) : null}
    </div>
  );
}

/**
 * 사용자 발급 — 새 사람에게 업무 계정을 내준다. 구성원 · 역할 · 범위를 함께 정한다.
 * 발급하면 계정은 확인 대기로 생기고 활성화 링크가 메일로 간다.
 */
export function IssueDialog({ onClose, onIssued }: { onClose: () => void; onIssued: () => void }) {
  const roles = useQuery(getOrgRolesOptions());
  const projects = useQuery(getProjectsOptions());
  const options = roleOptions(roles.data);
  const form = useForm<FormValues>({
    mode: 'onBlur',
    defaultValues: { name: '', email: '', phone: '', roleId: '', projectId: '', confirmed: false },
  });
  const { register, formState, watch } = form;
  const errors = formState.errors;
  const role = options.find((option) => option.id === watch('roleId'));
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const requestKey = useRef<string | null>(null);

  const onIssue = form.handleSubmit(async (values) => {
    if (!role) {
      return;
    }
    setBusy(true);
    setFailure(null);
    requestKey.current ??= crypto.randomUUID();
    try {
      await issueAccount(
        {
          name: values.name,
          email: values.email,
          phone: values.phone,
          role,
          projectId: values.projectId || null,
        },
        requestKey.current,
      );
      onIssued();
    } catch (error) {
      // 권한이 없어 막힌 것은 서버가 준 까닭을 그대로 보인다
      setFailure(
        error instanceof HttpError && error.status === 403
          ? t('org.issue.forbidden')
          : t('org.issue.failed'),
      );
    } finally {
      setBusy(false);
    }
  });

  return (
    <Dialog open title={t('org.issue.title')} onClose={onClose}>
      <form noValidate onSubmit={(event) => void onIssue(event)} className="flex flex-col gap-3">
        {failure ? (
          <p role="alert" className="flex items-center gap-2 text-tone-danger-fg">
            <Icon name="alert" size="sm" />
            {failure}
          </p>
        ) : null}
        <TextField
          label={t('org.issue.name')}
          autoComplete="off"
          error={errors.name?.message}
          {...register('name', {
            validate: (value) => validMemberName(value) || t('org.issue.name.required'),
          })}
        />
        <TextField
          label={t('org.issue.email')}
          type="email"
          inputMode="email"
          autoComplete="off"
          hint={t('org.issue.email.hint')}
          error={errors.email?.message}
          {...register('email', {
            validate: (value) => validMemberEmail(value) || t('org.issue.email.invalid'),
          })}
        />
        <TextField
          label={t('org.issue.phone')}
          optional
          inputMode="numeric"
          autoComplete="off"
          error={errors.phone?.message}
          {...register('phone', {
            validate: (value) => validPhone(value) || t('org.issue.phone.invalid'),
          })}
        />
        <SelectField
          label={t('org.issue.role')}
          error={errors.roleId?.message}
          {...register('roleId', {
            validate: (value) => value !== '' || t('org.issue.role.required'),
          })}
        >
          <option value="">{t('org.issue.role.pick')}</option>
          {options.map((option) => (
            <option key={option.id} value={option.id}>
              {option.scope ? `${option.name} (${option.scope})` : option.name}
            </option>
          ))}
        </SelectField>
        {role && role.scope !== '조직' ? (
          <SelectField
            label={t('org.issue.scope')}
            error={errors.projectId?.message}
            {...register('projectId', {
              validate: (value) =>
                role.scope !== '프로젝트' || value !== '' || t('org.issue.scope.required'),
            })}
          >
            <option value="">
              {t(role.scope === '프로젝트' ? 'org.issue.scope.pick' : 'org.issue.scope.org')}
            </option>
            {(projects.data?.items ?? []).map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
          </SelectField>
        ) : null}
        <Checkbox
          label={t('org.issue.confirmed')}
          hint={t('org.issue.confirmed.hint')}
          error={errors.confirmed?.message}
          {...register('confirmed', {
            validate: (value) => value || t('org.issue.confirmed.required'),
          })}
        />
        <div className="mt-3 flex flex-wrap justify-end gap-2">
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" variant="primary" busy={busy} busyLabel={t('org.issue.busy')}>
            {t('org.issue.submit')}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
