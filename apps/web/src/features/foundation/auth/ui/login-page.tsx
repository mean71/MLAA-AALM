import { Link } from 'react-router';
import { t } from '../../../../shared/i18n/t';
import { Button } from '../../../../shared/ui/base/button';
import { Icon } from '../../../../shared/ui/icon/icon';
import { useLogin, type LoginFailure } from '../api/use-auth';

/** 실패 글 — 까닭을 가르지 않는 한 문구, 속도 제한만 다시 시도할 수 있는 때를 알린다 */
export function loginFailureText(failure: LoginFailure): string {
  if (failure.kind === 'rate-limited') {
    return failure.seconds === null
      ? t('auth.rateLimitedNoTime')
      : t('auth.rateLimited', { seconds: failure.seconds });
  }
  return t('login.failed');
}

/**
 * 로그인 — 넣을 칸이 없다. 패스키 창이 떠 있는 동안 단추가 「확인 중」으로 바뀐다.
 * 성공하면 배치 틀이 세션을 보고 원래 가려던 주소(없으면 대시보드)로 보낸다.
 */
export function LoginPage() {
  const { login, busy, failure } = useLogin();
  return (
    <section className="flex w-full max-w-(--mlaa-size-auth-form) flex-col gap-4">
      <h1 className="text-2xl font-bold text-text-strong">{t('page.login.title')}</h1>
      <p className="text-md text-text-muted">{t('login.how')}</p>
      {failure ? (
        <p role="alert" className="flex items-center gap-2 text-lg text-tone-danger-fg">
          <Icon name="alert" size="sm" />
          {loginFailureText(failure)}
        </p>
      ) : null}
      <Button
        variant="primary"
        block
        busy={busy}
        busyLabel={t('login.busy')}
        onClick={() => void login()}
      >
        {t('login.submit')}
      </Button>
      <p className="text-md">
        <Link to="/signup" className="rounded-sm text-text-link underline">
          {t('login.signup')}
        </Link>
      </p>
    </section>
  );
}
