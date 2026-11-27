import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useNavigate } from 'react-router';
import {
  postAuthActivationCheck,
  postAuthEmailCodes,
  postAuthEmailCodesVerify,
} from '../../../../shared/api/generated/sdk.gen';
import { HttpError } from '../../../../shared/api/http-error';
import { problemShape } from '../../../../shared/api/problem-display';
import { writeHeaders } from '../../../../shared/api/write-headers';
import { t } from '../../../../shared/i18n/t';
import { Button } from '../../../../shared/ui/base/button';
import { TextField } from '../../../../shared/ui/base/field';
import { Skeleton } from '../../../../shared/ui/base/skeleton';
import { Icon } from '../../../../shared/ui/icon/icon';
import { registerFirstPasskey } from '../model/passkey';
import { readFragmentCode } from '../model/signup';

function failureText(error: unknown, fallback: string): string {
  if (error instanceof HttpError && problemShape(error) === 'rate-limited') {
    return error.retryAfterSeconds === null
      ? t('auth.rateLimitedNoTime')
      : t('auth.rateLimited', { seconds: error.retryAfterSeconds });
  }
  return fallback;
}

function Alert({ children }: { children: string }) {
  return (
    <p role="alert" className="flex items-center gap-2 text-lg text-tone-danger-fg">
      <Icon name="alert" size="sm" />
      {children}
    </p>
  );
}

function Steps({ current }: { current: 1 | 2 | 3 }) {
  const steps = [t('activate.steps.1'), t('activate.steps.2'), t('activate.steps.3')];
  return (
    <ol aria-label={t('activate.steps.label')} className="flex flex-wrap gap-x-4 gap-y-1 text-md">
      {steps.map((label, index) => (
        <li
          key={label}
          aria-current={index + 1 === current ? 'step' : undefined}
          className={index + 1 === current ? 'font-bold text-text-strong' : 'text-text-subtle'}
        >
          {index + 1}. {label}
        </li>
      ))}
    </ol>
  );
}

/** ① 활성화할 계정 확인 — 여는 것만으로는 코드가 쓰이지 않고 인증번호도 보내지 않는다 */
function CheckStep({ code, onNext }: { code: string; onNext: () => void }) {
  const check = useQuery({
    queryKey: ['activation-check', code],
    queryFn: async () =>
      (
        await postAuthActivationCheck({
          headers: writeHeaders(),
          body: { activation_code: code },
          throwOnError: true,
        })
      ).data,
    retry: false,
    staleTime: Infinity,
    gcTime: 0,
  });

  if (check.isPending) {
    return (
      <div role="status" aria-label={t('common.loading')}>
        <Skeleton className="h-10 w-full" />
      </div>
    );
  }
  if (check.isError || !check.data.valid) {
    return <Alert>{failureText(check.error, t('activate.unusable'))}</Alert>;
  }
  return (
    <div className="flex flex-col gap-4">
      <p className="text-lg font-semibold text-text-strong">
        {check.data.account_display ?? t('activate.account.unknown')}
      </p>
      <p className="text-md leading-body text-text-muted">{t('activate.notice')}</p>
      <Button variant="primary" block onClick={onNext}>
        {t('activate.next')}
      </Button>
    </div>
  );
}

/** ② 이메일 인증번호 — 발급자가 등록한 주소로 보낸다. 주소를 이 화면에서 바꾸지 못한다 */
function EmailStep({ code, onNext }: { code: string; onNext: () => void }) {
  const form = useForm<{ number: string }>({ defaultValues: { number: '' } });
  const [flowToken, setFlowToken] = useState<string | null>(null);
  const [busy, setBusy] = useState<'send' | 'verify' | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  const onSend = async () => {
    setBusy('send');
    setFailure(null);
    try {
      const { data } = await postAuthEmailCodes({
        headers: writeHeaders(),
        body: { purpose: '활성화', activation_code: code },
        throwOnError: true,
      });
      setFlowToken(data.flow_token);
    } catch (error) {
      setFailure(failureText(error, t('signup.send.failed')));
    } finally {
      setBusy(null);
    }
  };

  const onVerify = form.handleSubmit(async ({ number }) => {
    if (!flowToken) {
      return;
    }
    setBusy('verify');
    setFailure(null);
    try {
      await postAuthEmailCodesVerify({
        headers: writeHeaders(),
        body: { flow_token: flowToken, code: number.trim(), activation_code: code },
        throwOnError: true,
      });
      onNext();
    } catch (error) {
      if (error instanceof HttpError && problemShape(error) === 'rate-limited') {
        setFailure(failureText(error, ''));
      } else {
        form.setError('number', { message: t('signup.code.wrong') });
      }
    } finally {
      setBusy(null);
    }
  });

  return (
    <form noValidate onSubmit={(event) => void onVerify(event)} className="flex flex-col gap-4">
      <p className="text-md leading-body text-text-muted">{t('activate.email.to')}</p>
      <p className="text-md leading-body text-text-muted">{t('activate.email.what')}</p>
      {failure ? <Alert>{failure}</Alert> : null}
      <div>
        <Button
          busy={busy === 'send'}
          busyLabel={t('signup.send.busy')}
          onClick={() => void onSend()}
        >
          {t('signup.send')}
        </Button>
      </div>
      {flowToken ? (
        <>
          <p role="status" className="text-md text-text-muted">
            {t('signup.sent')}
          </p>
          <TextField
            label={t('signup.code')}
            inputMode="numeric"
            autoComplete="one-time-code"
            error={form.formState.errors.number?.message}
            {...form.register('number', {
              validate: (value) => value.trim().length > 0 || t('signup.code.required'),
            })}
          />
          <Button
            type="submit"
            variant="primary"
            block
            busy={busy === 'verify'}
            busyLabel={t('signup.verify.busy')}
          >
            {t('signup.verify')}
          </Button>
        </>
      ) : null}
    </form>
  );
}

/** ③ 패스키 등록 — 활성화 코드는 등록을 끝내는 요청에서만 쓰인다 */
function PasskeyStep({ code, onDone }: { code: string; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const onRegister = async () => {
    setBusy(true);
    setFailure(null);
    try {
      await registerFirstPasskey(code);
      onDone();
    } catch (error) {
      setFailure(failureText(error, t('signup.passkey.failed')));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-col gap-4">
      <p className="text-md leading-body text-text-muted">{t('signup.passkey.info')}</p>
      {failure ? <Alert>{failure}</Alert> : null}
      <Button
        variant="primary"
        block
        busy={busy}
        busyLabel={t('signup.passkey.busy')}
        onClick={() => void onRegister()}
      >
        {t('activate.passkey.submit')}
      </Button>
    </div>
  );
}

const TITLES = {
  1: 'page.activate.title',
  2: 'activate.email.title',
  3: 'activate.passkey.title',
} as const;

/**
 * 첫 접속(활성화) — ① 계정 확인 → ② 이메일 인증번호 → ③ 패스키 등록 → 로그인.
 * 활성화 코드는 메일 링크의 # 조각에서 읽어 메모리에만 두고 주소에서 지운다. 링크 없이 열었으면 손으로 넣는다.
 */
export function ActivationPage() {
  const navigate = useNavigate();
  const [code, setCode] = useState(() => readFragmentCode(window.location.hash));
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const manual = useForm<{ code: string }>({ defaultValues: { code: '' } });
  useEffect(() => {
    if (window.location.hash) {
      window.history.replaceState(
        window.history.state,
        '',
        window.location.pathname + window.location.search,
      );
    }
  }, []);

  let body;
  if (code === null) {
    body = (
      <form
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(event) =>
          void manual.handleSubmit((values) => setCode(values.code.trim()))(event)
        }
      >
        <TextField
          label={t('activate.code')}
          autoComplete="off"
          error={manual.formState.errors.code?.message}
          {...manual.register('code', {
            validate: (value) => value.trim().length > 0 || t('activate.code.required'),
          })}
        />
        <Button type="submit" variant="primary" block>
          {t('activate.next')}
        </Button>
      </form>
    );
  } else if (step === 1) {
    body = <CheckStep code={code} onNext={() => setStep(2)} />;
  } else if (step === 2) {
    body = <EmailStep code={code} onNext={() => setStep(3)} />;
  } else {
    body = <PasskeyStep code={code} onDone={() => navigate('/login', { replace: true })} />;
  }

  return (
    <section className="flex w-full max-w-140 flex-col gap-4">
      <h1 className="text-2xl font-bold text-text-strong">{t(TITLES[step])}</h1>
      <Steps current={step} />
      {body}
    </section>
  );
}
