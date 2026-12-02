import { useQ } from '../../../../shared/api/queries.generated';

import { useRef, useState } from 'react';
import { useForm } from 'react-hook-form';

import { applyFormErrors } from '../../../../shared/api/form-errors';
import { HttpError } from '../../../../shared/api/http-error';
import { t } from '../../../../shared/i18n/t';
import { Button } from '../../../../shared/ui/base/button';
import { Checkbox, TextField } from '../../../../shared/ui/base/field';
import { Icon } from '../../../../shared/ui/icon/icon';
import {
  grantChoices,
  pickedGrants,
  projectPickErrors,
  validMemberEmail,
  validMemberName,
  validPhone,
  type ProjectPick,
  type ProjectPickError,
} from '../model/accounts';
import { issueAccount } from '../api/accounts';
import { PermissionOptions } from './permission-options';

interface FormValues {
  name: string;
  email: string;
  phone: string;
  confirmed: boolean;
}

/**
 * 사용자 발급 — 새 사람에게 업무 계정을 내준다. 구성원과 권한을 함께 정한다.
 * 역할은 하나를 고르지 않고 여러 개 켠다 — 바탕(조직 구성원) · 조직 전체 역할 · 프로젝트마다 역할들.
 * 승인자는 발급에 붙이지 않는다(같은 패스키 다시 확인이 필요한 할당).
 * 켠 것은 계정 발급 한 요청에 할당 여럿으로 함께 간다.
 * 발급하면 계정은 확인 대기로 생기고 활성화 링크가 메일로 간다.
 * 편집 방식은 옆 패널 — 계정 표를 가리지 않고 옆에 열고, 끝나면 새 계정의 활성화 탭으로 간다.
 * 바깥을 눌러도 닫히지 않는다 — [취소]로 닫고, 적은 값이 있으면 한 번 묻는다.
 */
export function IssuePanel({
  onClose,
  onIssued,
}: {
  onClose: () => void;
  onIssued: (accountId: string) => void;
}) {
  const roles = useQ('Q-0019-13', undefined);
  const projects = useQ('Q-0019-08', undefined);
  const choices = grantChoices(roles.data);
  const form = useForm<FormValues>({
    mode: 'onBlur',
    defaultValues: { name: '', email: '', phone: '', confirmed: false },
  });
  const { register, formState } = form;
  const errors = formState.errors;
  const [orgOn, setOrgOn] = useState<Set<string>>(() => new Set());
  const [rows, setRows] = useState<ProjectPick[]>([]);
  const [rowErrors, setRowErrors] = useState<Record<string, ProjectPickError>>({});
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  // 적은 값이 있을 때 취소하면 한 번 묻는다
  const [asking, setAsking] = useState(false);
  const dirty = formState.isDirty || orgOn.size > 0 || rows.length > 0;
  const requestKey = useRef<string | null>(null);

  const onIssue = form.handleSubmit(async (values) => {
    const found = projectPickErrors(rows);
    setRowErrors(found);
    const grants = pickedGrants(choices, orgOn, rows);
    if (Object.keys(found).length > 0) {
      return;
    }
    if (grants.length === 0) {
      setFailure(t('org.issue.perm.none'));
      return;
    }
    setBusy(true);
    setFailure(null);
    requestKey.current ??= crypto.randomUUID();
    try {
      const accountId = await issueAccount(
        {
          name: values.name,
          email: values.email,
          phone: values.phone,
          grants,
        },
        requestKey.current,
      );
      onIssued(accountId);
    } catch (error) {
      applyFormErrors(error, form.setError, {
        '/name': 'name',
        '/email': 'email',
        '/phone': 'phone',
        '/out_of_band_confirmed': 'confirmed',
      });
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
    <aside
      aria-labelledby="issue-panel-title"
      data-screen-id="PG-ORG-03"
      className="w-full shrink-0 rounded-card border border-surface-border bg-surface-raised p-4"
    >
      <form noValidate onSubmit={(event) => void onIssue(event)} className="flex flex-col gap-3">
        <h2
          id="issue-panel-title"
          data-design-id="PG-ORG-03:title"
          className="text-xl font-bold text-text-strong"
        >
          {t('org.issue.title')}
        </h2>
        <p className="text-md text-text-muted">{t('org.issue.lead')}</p>
        {failure ? (
          <p role="alert" className="flex items-start gap-2 text-tone-danger-fg">
            <Icon name="alert" size="sm" />
            <span>{failure}</span>
          </p>
        ) : null}
        <TextField
          data-design-id="PG-ORG-03:f-name"
          label={t('org.issue.name')}
          autoComplete="off"
          autoFocus
          maxLength={200}
          hint={t('org.issue.name.hint')}
          error={errors.name?.message}
          {...register('name', {
            validate: (value) => validMemberName(value) || t('org.issue.name.required'),
          })}
        />
        <TextField
          data-design-id="PG-ORG-03:f-email"
          label={t('org.issue.email')}
          type="email"
          inputMode="email"
          autoComplete="off"
          placeholder="name@example.com"
          hint={t('org.issue.email.hint')}
          error={errors.email?.message}
          {...register('email', {
            setValueAs: (value: string) => value.trim(),
            validate: (value) => validMemberEmail(value) || t('org.issue.email.invalid'),
          })}
        />
        <TextField
          data-design-id="PG-ORG-03:f-phone"
          label={t('org.issue.phone')}
          optional
          type="tel"
          inputMode="numeric"
          autoComplete="off"
          maxLength={11}
          placeholder="01012345678"
          hint={t('org.issue.phone.hint')}
          error={errors.phone?.message}
          {...register('phone', {
            setValueAs: (value: string) => value.trim(),
            validate: (value) => validPhone(value) || t('org.issue.phone.invalid'),
          })}
        />
        <section
          aria-label={t('org.issue.perm.title')}
          className="flex flex-col gap-2 border-t border-surface-border pt-3"
        >
          <h3 className="text-md font-semibold text-text-strong">{t('org.issue.perm.title')}</h3>
          <PermissionOptions
            choices={choices}
            projects={projects.data?.items ?? []}
            orgOn={orgOn}
            onOrgChange={setOrgOn}
            rows={rows}
            onRowsChange={(next) => {
              setRows(next);
              setRowErrors({});
            }}
            rowErrors={rowErrors}
            disabled={busy}
            approveBlocked={t('org.issue.approverBlocked')}
            ids={{ base: 'PG-ORG-03:f-base', org: 'PG-ORG-03:f-org', project: 'PG-ORG-03:f-prj' }}
          />
        </section>
        <Checkbox
          data-design-id="PG-ORG-03:f-confirm"
          label={t('org.issue.confirmed')}
          hint={t('org.issue.confirmed.hint')}
          error={errors.confirmed?.message}
          {...register('confirmed', {
            validate: (value) => value || t('org.issue.confirmed.required'),
          })}
        />
        {asking ? (
          <div
            role="group"
            aria-label={t('common.discardAsk')}
            className="mt-3 flex flex-wrap items-center justify-end gap-2"
          >
            <span className="text-md text-text-strong">{t('common.discardAsk')}</span>
            <Button variant="danger" onClick={onClose}>
              {t('common.discard')}
            </Button>
            <Button onClick={() => setAsking(false)}>{t('common.keepEditing')}</Button>
          </div>
        ) : (
          <div className="mt-3 flex flex-wrap justify-end gap-2">
            <Button
              data-design-id="PG-ORG-03:b-cancel"
              disabled={busy}
              onClick={() => {
                if (dirty) {
                  setAsking(true);
                } else {
                  onClose();
                }
              }}
            >
              {t('common.cancel')}
            </Button>
            <Button
              data-design-id="PG-ORG-03:b-issue"
              type="submit"
              variant="primary"
              // 역할 목록을 읽기 전에는 붙일 역할을 알 수 없어 발급하지 않는다
              disabled={!roles.data}
              busy={busy}
              busyLabel={t('org.issue.busy')}
            >
              {t('org.issue.submit')}
            </Button>
          </div>
        )}
      </form>
    </aside>
  );
}
