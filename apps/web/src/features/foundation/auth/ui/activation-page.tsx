import { useActivationCheck, sendActivationCode, verifyActivationCode } from '../api/activation';

import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useLocation, useNavigate } from 'react-router';

import { HttpError } from '../../../../shared/api/http-error';
import { formatWait } from '../../../../shared/lib/wait';
import { problemShape } from '../../../../shared/api/problem-display';

import { t } from '../../../../shared/i18n/t';
import { Button } from '../../../../shared/ui/base/button';
import { TextField } from '../../../../shared/ui/base/field';
import { Skeleton } from '../../../../shared/ui/base/skeleton';
import { Icon } from '../../../../shared/ui/icon/icon';
import { registerFirstPasskey } from '../api/passkey';
import { readFragmentCode } from '../model/signup';

// 이 창에서 주소의 # 조각으로 받은 활성화 코드 — 주소에서 지운 뒤 화면이 곧바로 다시 그려져도(로그아웃 직후 세션을 다시 읽는 동안 등)
// 잃지 않게 메모리에만 잠깐 둔다. 첫 접속을 끝내거나 손으로 코드를 넣거나 1분이 지나면 쓰지 않는다.
const HELD_FOR_MS = 60_000;
let held: { code: string; at: number } | null = null;

/** 주소의 코드를 읽고, 없으면 이 창에서 방금 받은 코드를 쓴다 */
function initialCode(hash: string): string | null {
  const fromHash = readFragmentCode(hash);
  if (fromHash) {
    held = { code: fromHash, at: Date.now() };
    return fromHash;
  }
  return held && Date.now() - held.at < HELD_FOR_MS ? held.code : null;
}

/** 잠깐 둔 코드를 버린다 */
export function forgetHeldActivationCode() {
  held = null;
}

function failureText(error: unknown, fallback: string): string {
  if (error instanceof HttpError && problemShape(error) === 'rate-limited') {
    return error.retryAfterSeconds === null
      ? t('auth.rateLimitedNoTime')
      : t('auth.rateLimited', { wait: formatWait(error.retryAfterSeconds) });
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

/** 단계마다 화면 설계의 화면 — ① PG-AUTH-03 · ② PG-AUTH-04 · ③ PG-AUTH-03-D1 */
const STAGES = {
  1: { title: 'page.activate.title', titleId: 'PG-AUTH-03:title', stepsId: 'PG-AUTH-03:d-steps' },
  2: {
    title: 'activate.email.title',
    titleId: 'PG-AUTH-04:title',
    stepsId: 'PG-AUTH-04:d-steps',
  },
  3: {
    title: 'activate.passkey.title',
    titleId: 'PG-AUTH-03-D1:title',
    stepsId: 'PG-AUTH-03-D1:d-steps',
  },
} as const;

function Steps({ current }: { current: 1 | 2 | 3 }) {
  const steps = [t('activate.steps.1'), t('activate.steps.2'), t('activate.steps.3')];
  return (
    <ol
      data-design-id={STAGES[current].stepsId}
      aria-label={t('activate.steps.label')}
      className="flex flex-wrap gap-x-4 gap-y-1 text-md"
    >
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
function CheckStep({ code, onNext }: { code: string; onNext: (account: string) => void }) {
  const check = useActivationCheck(code);

  if (check.isPending) {
    return (
      <div role="status" aria-label={t('common.loading')}>
        <Skeleton className="h-10 w-full" />
      </div>
    );
  }
  if (check.isError || !check.data.valid) {
    return (
      <Alert designId="PG-AUTH-03:e-code">{failureText(check.error, t('activate.unusable'))}</Alert>
    );
  }
  const account = check.data.account_display ?? t('activate.account.unknown');
  return (
    <div className="flex flex-col gap-4">
      <p data-design-id="PG-AUTH-03:d-acct" className="text-lg font-semibold text-text-strong">
        {account}
      </p>
      <p data-design-id="PG-AUTH-03:d-notice" className="text-md leading-body text-text-muted">
        {t('activate.notice')}
      </p>
      <Button
        data-design-id="PG-AUTH-03:b-next"
        variant="primary"
        block
        onClick={() => onNext(account)}
      >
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
      const { data } = await sendActivationCode(code);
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
      await verifyActivationCode(flowToken, number, code);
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
      <p data-design-id="PG-AUTH-04:d-to" className="text-md leading-body text-text-muted">
        {t('activate.email.to')}
      </p>
      <p data-design-id="PG-AUTH-04:d-what" className="text-md leading-body text-text-muted">
        {t('activate.email.what')}
      </p>
      {failure ? <Alert>{failure}</Alert> : null}
      <div>
        <Button
          data-design-id="PG-AUTH-04:b-send"
          busy={busy === 'send'}
          busyLabel={t('signup.send.busy')}
          onClick={() => void onSend()}
        >
          {t('signup.send')}
        </Button>
      </div>
      {flowToken ? (
        <>
          <p data-design-id="PG-AUTH-04:d-sent" role="status" className="text-md text-text-muted">
            {t('signup.sent')}
          </p>
          <TextField
            data-design-id="PG-AUTH-04:f-num"
            label={t('signup.code')}
            inputMode="numeric"
            autoComplete="one-time-code"
            error={form.formState.errors.number?.message}
            {...form.register('number', {
              validate: (value) => value.trim().length > 0 || t('signup.code.required'),
            })}
          />
          <Button
            data-design-id="PG-AUTH-04:b-verify"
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
function PasskeyStep({
  code,
  account,
  onDone,
}: {
  code: string;
  account: string;
  onDone: () => void;
}) {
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
      <p data-design-id="PG-AUTH-03-D1:d-acct" className="text-lg font-semibold text-text-strong">
        {account}
      </p>
      <p data-design-id="PG-AUTH-03-D1:d-pk-info" className="text-md leading-body text-text-muted">
        {t('signup.passkey.info')}
      </p>
      {failure ? <Alert designId="PG-AUTH-03-D1:e-pk">{failure}</Alert> : null}
      <Button
        data-design-id="PG-AUTH-03-D1:b-pk"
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

/**
 * 첫 접속(활성화) — ① 계정 확인 → ② 이메일 인증번호 → ③ 패스키 등록 → 로그인.
 * 활성화 코드는 메일 링크의 # 조각에서 읽어 메모리에만 두고 주소에서 지운다. 링크 없이 열었으면 손으로 넣는다.
 */
export function ActivationPage() {
  const navigate = useNavigate();
  // 라우터가 가진 주소를 먼저 본다 — 창의 주소는 라우터가 이 화면을 그린 뒤에 맞춰질 수 있다
  const { hash } = useLocation();
  const [code, setCode] = useState(() => initialCode(hash || window.location.hash));
  const [step, setStep] = useState<1 | 2 | 3>(1);
  // ① 단계에서 확인한 계정 표시 — ③ 패스키 등록에서 다시 보인다(다시 조회하지 않는다)
  const [account, setAccount] = useState<string | null>(null);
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
          void manual.handleSubmit((values) => {
            forgetHeldActivationCode();
            setCode(values.code.trim());
          })(event)
        }
      >
        <TextField
          data-design-id="PG-AUTH-03:f-code"
          label={t('activate.code')}
          autoComplete="off"
          error={manual.formState.errors.code?.message}
          {...manual.register('code', {
            validate: (value) => value.trim().length > 0 || t('activate.code.required'),
          })}
        />
        <Button data-design-id="PG-AUTH-03:b-next" type="submit" variant="primary" block>
          {t('activate.next')}
        </Button>
      </form>
    );
  } else if (step === 1) {
    body = (
      <CheckStep
        code={code}
        onNext={(shown) => {
          setAccount(shown);
          setStep(2);
        }}
      />
    );
  } else if (step === 2) {
    body = <EmailStep code={code} onNext={() => setStep(3)} />;
  } else {
    body = (
      <PasskeyStep
        code={code}
        account={account ?? t('activate.account.unknown')}
        onDone={() => {
          forgetHeldActivationCode();
          void navigate('/login', { replace: true });
        }}
      />
    );
  }

  return (
    <section className="flex w-full max-w-(--mlaa-size-auth-form-wide) flex-col gap-4">
      <h1 data-design-id={STAGES[step].titleId} className="text-2xl font-bold text-text-strong">
        {t(STAGES[step].title)}
      </h1>
      <Steps current={step} />
      {body}
    </section>
  );
}
