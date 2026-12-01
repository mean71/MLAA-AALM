import { useQ } from '../../../../shared/api/queries.generated';

import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router';

import type { PostAuthSignupResponse } from '../../../../shared/api/generated/types.gen';
import { applyFormErrors } from '../../../../shared/api/form-errors';
import { HttpError } from '../../../../shared/api/http-error';
import { problemShape } from '../../../../shared/api/problem-display';
import { t } from '../../../../shared/i18n/t';
import { Button } from '../../../../shared/ui/base/button';
import { Checkbox, TextField } from '../../../../shared/ui/base/field';
import { Skeleton } from '../../../../shared/ui/base/skeleton';
import { Icon } from '../../../../shared/ui/icon/icon';
import { ErrorState } from '../../../../shared/ui/state/state-panel';
import { registerFirstPasskey } from '../api/passkey';
import {
  readFragmentCode,
  validDisplayName,
  validEmail,
  validOrganizationName,
  type LegalVersions,
  type SignupGate,
} from '../model/signup';
import { sendSignupCode, signup, verifySignupCode } from '../api/signup';

/** 속도 제한이면 다시 시도할 수 있는 때를, 아니면 넘겨받은 글을 돌려준다 */
function failureText(error: unknown, fallback: string): string {
  if (error instanceof HttpError && error.status === 503) {
    return '지금은 가입을 준비하지 못했습니다 — 잠시 뒤 다시 시도해 주세요.';
  }
  if (error instanceof HttpError && problemShape(error) === 'rate-limited') {
    const next =
      error.retryAfterSeconds === null
        ? t('auth.rateLimitedNoTime')
        : t('auth.rateLimited', { seconds: error.retryAfterSeconds });
    return error.detail ? error.detail + ' — ' + next : next;
  }
  return fallback;
}

function Alert({ children, designId }: { children: string; designId?: string }) {
  return (
    <p
      data-design-id={designId}
      role="alert"
      className="flex items-center gap-2 text-lg text-tone-danger-fg"
    >
      <Icon name="alert" size="sm" />
      {children}
    </p>
  );
}

/** 단계마다 화면 설계의 화면 — 제목 글과 항목 ID */
const STAGES = {
  1: { title: 'page.signup.title', titleId: 'PG-AUTH-02:title', stepsId: 'PG-AUTH-02:d-steps' },
  2: {
    title: 'signup.passkey.title',
    titleId: 'PG-AUTH-02-D1:title',
    stepsId: 'PG-AUTH-02-D1:d-steps',
  },
  3: {
    title: 'signup.recovery.title',
    titleId: 'PG-AUTH-02-D2:title',
    stepsId: 'PG-AUTH-02-D2:d-steps',
  },
} as const;

/** 고지 문서 보기 — 새 창으로 연다(가입 양식에 넣던 값을 잃지 않게) */
function LegalLink({ designId, to, children }: { designId: string; to: string; children: string }) {
  return (
    <Link
      data-design-id={designId}
      to={to}
      target="_blank"
      rel="noreferrer"
      className="inline-flex items-center gap-1 rounded-sm text-text-link underline"
    >
      {children}
      <Icon name="external" size="sm" />
      <span className="sr-only">{t('common.newWindow')}</span>
    </Link>
  );
}

/** 가입 단계 — 지금 단계에 표시 */
function Steps({ current }: { current: 1 | 2 | 3 }) {
  const steps = [t('signup.steps.1'), t('signup.steps.2'), t('signup.steps.3')];
  return (
    <ol
      data-design-id={STAGES[current].stepsId}
      aria-label={t('signup.steps.label')}
      className="flex flex-wrap gap-x-4 gap-y-1 text-md"
    >
      {steps.map((label, index) => {
        const now = index + 1 === current;
        return (
          <li
            key={label}
            aria-current={now ? 'step' : undefined}
            className={now ? 'font-bold text-text-strong' : 'text-text-subtle'}
          >
            {index + 1}. {label}
          </li>
        );
      })}
    </ol>
  );
}

interface FormValues {
  invite: string;
  email: string;
  code: string;
  org: string;
  name: string;
  terms: boolean;
  age: boolean;
  news: boolean;
}

/** 다시 받을 수 있는 시각 — 시 · 분 */
/** 날짜 — 연-월-일(2026-11-20) */
function dayText(iso: string): string {
  const date = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function clock(iso: string): string {
  return new Date(iso).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });
}

/** ① 이메일 확인 · 조직과 이름 · 동의 */
function SignupForm({
  gate,
  invitationCode,
  versions,
  effective,
  onDone,
}: {
  gate: Exclude<SignupGate, '닫힘'>;
  invitationCode: string | null;
  versions: LegalVersions;
  /** 동의하는 버전의 시행일(연-월-일) */
  effective: { terms: string; privacy: string };
  onDone: (response: PostAuthSignupResponse, organizationName: string) => void;
}) {
  const inviteOnly = gate === '초대만';
  const form = useForm<FormValues>({
    mode: 'onBlur',
    defaultValues: {
      invite: invitationCode ?? '',
      email: '',
      code: '',
      org: '',
      name: '',
      terms: false,
      age: false,
      news: false,
    },
  });
  const { register, formState, getValues, setError, trigger } = form;
  const errors = formState.errors;

  const [sent, setSent] = useState<{ flowToken: string; resendAfter: string } | null>(null);
  const [emailCodeId, setEmailCodeId] = useState<string | null>(null);
  const [busy, setBusy] = useState<'send' | 'verify' | 'join' | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  // 가입 요청 번호 — 끊겨서 다시 누를 때 같은 값을 보내 두 번 가입되지 않게 한다
  const requestKey = useRef<string | null>(null);

  const showFieldErrors = (error: unknown) =>
    applyFormErrors(error, setError, {
      '/email': 'email',
      '/invitation_code': 'invite',
      '/code': 'code',
      '/organization_name': 'org',
      '/display_name': 'name',
      '/age_confirmed': 'age',
      '/consents/0/choice': 'terms',
      '/consents/1/choice': 'terms',
      '/consents/2/choice': 'age',
      '/consents/3/choice': 'news',
    });
  const invite = () => (inviteOnly ? getValues('invite').trim() : null);

  const onSend = async () => {
    if (!(await trigger(inviteOnly ? ['email', 'invite'] : ['email']))) {
      return;
    }
    setBusy('send');
    setFailure(null);
    try {
      const result = await sendSignupCode(getValues('email'), invite());
      setSent({ flowToken: result.flow_token, resendAfter: result.resend_after });
    } catch (error) {
      showFieldErrors(error);
      setFailure(failureText(error, t('signup.send.failed')));
    } finally {
      setBusy(null);
    }
  };

  const onVerify = async () => {
    if (!sent || !(await trigger('code'))) {
      return;
    }
    setBusy('verify');
    setFailure(null);
    try {
      setEmailCodeId(await verifySignupCode(sent.flowToken, getValues('code')));
    } catch (error) {
      if (showFieldErrors(error)) {
        setFailure(t('signup.failed'));
      } else if (
        error instanceof HttpError &&
        (problemShape(error) === 'rate-limited' || error.status === 503)
      ) {
        setFailure(failureText(error, ''));
      } else {
        setError('code', { message: t('signup.code.wrong') });
      }
    } finally {
      setBusy(null);
    }
  };

  const onJoin = form.handleSubmit(async (values) => {
    if (!sent || !emailCodeId) {
      return;
    }
    setBusy('join');
    setFailure(null);
    requestKey.current ??= crypto.randomUUID();
    try {
      const response = await signup(
        {
          email: values.email,
          organizationName: values.org,
          displayName: values.name,
          flowToken: sent.flowToken,
          emailCodeId,
          invitationCode: invite(),
          versions,
          newsMail: values.news,
        },
        requestKey.current,
      );
      onDone(response, values.org.trim());
    } catch (error) {
      // 응답을 받았으면 다음 시도는 새 요청이다. 끊겼으면 같은 번호로 다시 보낸다
      if (error instanceof HttpError && error.status !== 0) {
        requestKey.current = null;
      }
      showFieldErrors(error);
      setFailure(failureText(error, t('signup.failed')));
    } finally {
      setBusy(null);
    }
  });

  const verified = emailCodeId !== null;
  return (
    <form noValidate onSubmit={(event) => void onJoin(event)} className="flex flex-col gap-4">
      <p data-design-id="PG-AUTH-02:d-two" className="text-md leading-body text-text-muted">
        {t('signup.two')}
      </p>
      {failure ? <Alert>{failure}</Alert> : null}
      {inviteOnly ? (
        <TextField
          data-design-id="PG-AUTH-02:f-invite"
          label={t('signup.invite')}
          hint={t('signup.invite.hint')}
          autoComplete="off"
          error={errors.invite?.message}
          {...register('invite', {
            validate: (value) => value.trim().length > 0 || t('signup.invite.required'),
          })}
        />
      ) : null}
      <TextField
        data-design-id="PG-AUTH-02:f-email"
        label={t('signup.email')}
        type="email"
        inputMode="email"
        autoComplete="email"
        readOnly={verified}
        hint={verified ? t('signup.email.verified') : undefined}
        error={errors.email?.message}
        action={
          verified ? undefined : (
            <Button
              data-design-id="PG-AUTH-02:b-send"
              className="h-10"
              busy={busy === 'send'}
              busyLabel={t('signup.send.busy')}
              onClick={() => void onSend()}
            >
              {t('signup.send')}
            </Button>
          )
        }
        {...register('email', {
          validate: (value) => validEmail(value) || t('signup.email.invalid'),
        })}
      />
      {sent && !verified ? (
        <>
          <p data-design-id="PG-AUTH-02:d-sent" role="status" className="text-md text-text-muted">
            {t('signup.sent')} {t('signup.sent.resendAt', { time: clock(sent.resendAfter) })}
          </p>
          <TextField
            data-design-id="PG-AUTH-02:f-num"
            label={t('signup.code')}
            inputMode="numeric"
            autoComplete="one-time-code"
            error={errors.code?.message}
            action={
              <Button
                data-design-id="PG-AUTH-02:b-verify"
                className="h-10"
                busy={busy === 'verify'}
                busyLabel={t('signup.verify.busy')}
                onClick={() => void onVerify()}
              >
                {t('signup.verify')}
              </Button>
            }
            {...register('code', {
              validate: (value) => value.trim().length > 0 || t('signup.code.required'),
            })}
          />
        </>
      ) : null}
      <TextField
        data-design-id="PG-AUTH-02:f-org"
        label={t('signup.org')}
        autoComplete="organization"
        error={errors.org?.message}
        {...register('org', {
          validate: (value) => validOrganizationName(value) || t('signup.org.required'),
        })}
      />
      <TextField
        data-design-id="PG-AUTH-02:f-name"
        label={t('signup.name')}
        autoComplete="name"
        error={errors.name?.message}
        {...register('name', {
          validate: (value) => validDisplayName(value) || t('signup.name.required'),
        })}
      />
      <Checkbox
        data-design-id="PG-AUTH-02:c-terms"
        label={t('signup.terms')}
        error={errors.terms?.message}
        {...register('terms', { validate: (value) => value || t('signup.terms.required') })}
      />
      <p className="flex flex-wrap gap-x-4 gap-y-1 text-md">
        <LegalLink designId="PG-AUTH-02:l-terms" to="/terms">
          {t('signup.terms.view')}
        </LegalLink>
        <LegalLink designId="PG-AUTH-02:l-privacy" to="/privacy">
          {t('signup.privacy.view')}
        </LegalLink>
      </p>
      <Checkbox
        data-design-id="PG-AUTH-02:c-age"
        label={t('signup.age')}
        error={errors.age?.message}
        {...register('age', { validate: (value) => value || t('signup.age.required') })}
      />
      <Checkbox
        data-design-id="PG-AUTH-02:c-opt"
        label={t('signup.opt.news')}
        hint={t('signup.opt.hint')}
        {...register('news')}
      />
      <p data-design-id="PG-AUTH-02:d-ver" className="text-md text-text-muted">
        {t('signup.versions', {
          terms: versions.terms,
          termsAt: effective.terms,
          privacy: versions.privacy,
          privacyAt: effective.privacy,
        })}
      </p>
      <Button
        data-design-id="PG-AUTH-02:b-join"
        type="submit"
        variant="primary"
        block
        disabled={!verified}
        busy={busy === 'join'}
        busyLabel={t('signup.submit.busy')}
      >
        {t('signup.submit')}
      </Button>
      <p data-design-id="PG-AUTH-02:d-made" className="text-md text-text-muted">
        {t('signup.made')}
      </p>
    </form>
  );
}

/** ② 소유자 계정 패스키 등록 — 넣을 칸이 없다. 가입 등록 코드는 화면에 보이지 않는다 */
function PasskeyStep({
  organizationName,
  registrationCode,
  onDone,
  onRestart,
}: {
  organizationName: string;
  registrationCode: string;
  onDone: () => void;
  onRestart: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const onRegister = async () => {
    setBusy(true);
    setFailure(null);
    try {
      await registerFirstPasskey(registrationCode);
      onDone();
    } catch (error) {
      setFailure(failureText(error, t('signup.passkey.failed')));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <p data-design-id="PG-AUTH-02-D1:d-acct" className="text-lg font-semibold text-text-strong">
        {t('signup.passkey.account', { org: organizationName })}
      </p>
      <p data-design-id="PG-AUTH-02-D1:d-pk-info" className="text-md leading-body text-text-muted">
        {t('signup.passkey.info')}
      </p>
      {failure ? <Alert designId="PG-AUTH-02-D1:e-code">{failure}</Alert> : null}
      <Button
        data-design-id="PG-AUTH-02-D1:b-pk"
        variant="primary"
        block
        busy={busy}
        busyLabel={t('signup.passkey.busy')}
        onClick={() => void onRegister()}
      >
        {t('signup.passkey.submit')}
      </Button>
      {failure ? (
        <Button data-design-id="PG-AUTH-02-D1:b-restart" variant="text" onClick={onRestart}>
          {t('signup.restart')}
        </Button>
      ) : null}
    </div>
  );
}

/** ③ 복구 코드 보관 — 코드는 이 화면에서 한 번만 보인다 */
function RecoveryStep({ recoveryCode, onNext }: { recoveryCode: string; onNext: () => void }) {
  const form = useForm<{ kept: boolean }>({ defaultValues: { kept: false } });
  return (
    <form
      noValidate
      onSubmit={(event) => void form.handleSubmit(onNext)(event)}
      className="flex flex-col gap-4"
    >
      <div data-design-id="PG-AUTH-02-D2:d-code">
        <h2 className="text-md font-semibold text-text-strong">{t('signup.recovery.code')}</h2>
        <p className="mt-1 rounded-md border border-surface-border bg-surface-sunken p-3 font-mono text-xl break-all text-text-strong">
          {recoveryCode}
        </p>
      </div>
      <p data-design-id="PG-AUTH-02-D2:d-how" className="text-md leading-body text-text-muted">
        {t('signup.recovery.how')}
      </p>
      <div>
        <Button data-design-id="PG-AUTH-02-D2:b-print" onClick={() => window.print()}>
          {t('signup.recovery.print')}
        </Button>
      </div>
      <Checkbox
        data-design-id="PG-AUTH-02-D2:c-kept"
        label={t('signup.recovery.kept')}
        error={form.formState.errors.kept?.message}
        {...form.register('kept', {
          validate: (value) => value || t('signup.recovery.kept.required'),
        })}
      />
      <Button data-design-id="PG-AUTH-02-D2:b-next" type="submit" variant="primary" block>
        {t('signup.recovery.next')}
      </Button>
    </form>
  );
}

type Stage =
  | { step: 1 }
  | { step: 2; response: PostAuthSignupResponse; organizationName: string }
  | { step: 3; recoveryCode: string };

/**
 * 가입 — ① 이메일 확인 · 조직과 이름 · 동의 → ② 소유자 계정 패스키 → ③ 복구 코드 보관.
 * 가입 등록 코드와 복구 코드는 이 화면의 메모리에만 있다: 새로 고치면 사라진다.
 */
export function SignupPage() {
  const navigate = useNavigate();
  const [stage, setStage] = useState<Stage>({ step: 1 });
  // 초대 링크의 # 조각 — 읽은 뒤 주소에서 지운다
  const [invitationCode] = useState(() => readFragmentCode(window.location.hash));
  useEffect(() => {
    if (window.location.hash) {
      window.history.replaceState(
        window.history.state,
        '',
        window.location.pathname + window.location.search,
      );
    }
  }, []);

  const gate = useQ('Q-0040-09', undefined);
  const terms = useQ('Q-0010-01', { query: { kind: '이용약관' } });
  const privacy = useQ('Q-0010-01', { query: { kind: '개인정보 처리방침' } });

  const queries = [gate, terms, privacy];
  const failed = queries.find((query) => query.isError);
  let body;
  if (stage.step === 2) {
    body = (
      <PasskeyStep
        organizationName={stage.organizationName}
        registrationCode={stage.response.registration_code}
        onDone={() => setStage({ step: 3, recoveryCode: stage.response.recovery_code })}
        onRestart={() => setStage({ step: 1 })}
      />
    );
  } else if (stage.step === 3) {
    body = (
      <RecoveryStep
        recoveryCode={stage.recoveryCode}
        onNext={() => navigate('/login', { replace: true })}
      />
    );
  } else if (failed) {
    body = (
      <ErrorState
        error={failed.error}
        onRetry={() => queries.forEach((query) => void query.refetch())}
        retrying={queries.some((query) => query.isFetching)}
      />
    );
  } else if (!gate.data || !terms.data || !privacy.data) {
    body = (
      <div role="status" aria-label={t('common.loading')} className="flex flex-col gap-3">
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
      </div>
    );
  } else if (gate.data.gate === '닫힘') {
    body = (
      <p data-design-id="PG-AUTH-02:d-closed" className="text-lg text-text-default">
        {gate.data.notice ?? t('signup.closed')}
      </p>
    );
  } else {
    body = (
      <SignupForm
        gate={gate.data.gate}
        invitationCode={invitationCode}
        versions={{ terms: terms.data.version, privacy: privacy.data.version }}
        effective={{
          terms: dayText(terms.data.effective_at),
          privacy: dayText(privacy.data.effective_at),
        }}
        onDone={(response, organizationName) => setStage({ step: 2, response, organizationName })}
      />
    );
  }

  return (
    <section className="flex w-full max-w-(--mlaa-size-auth-form-wide) flex-col gap-4">
      <h1
        data-design-id={STAGES[stage.step].titleId}
        className="text-2xl font-bold text-text-strong"
      >
        {t(STAGES[stage.step].title)}
      </h1>
      <Steps current={stage.step} />
      {body}
    </section>
  );
}
