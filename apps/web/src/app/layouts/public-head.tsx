import { Link, NavLink } from 'react-router';
import { useSession } from '../../features/foundation/auth';
import { cn } from '../../shared/lib/cn';
import { t } from '../../shared/i18n/t';
import { LinkButton } from '../../shared/ui/base/link-button';

/**
 * 공개 머리 — 로그인 전 화면(메인 · 서비스 설명 · 약관 · 로그인 · 가입 · 활성화)이 함께 쓴다.
 * 로고 표지(→ 첫 주소) · 「소개」(→ 서비스 설명) · [로그인]. 로그인했으면 [로그인] 자리에 [내 대시보드].
 * 로그인 화면에서는 [로그인]을 두지 않는다. 오른쪽 단추는 세션이 정해질 때까지 비워 둔다.
 * 가입은 머리에 두지 않는다 — 메인 페이지의 시작 단추와 로그인 화면의 [가입] 링크로 간다.
 * overlay면 바탕 없이 첫 화면의 빛 위에 얹힌다(메인 페이지).
 */
export function PublicHead({
  variant,
  overlay = false,
}: {
  variant: 'public' | 'auth-login' | 'auth';
  overlay?: boolean;
}) {
  const session = useSession();
  let action = null;
  if (session.status === 'signed-in') {
    action = (
      <LinkButton to="/" variant="secondary">
        {t('publicHead.toDashboard')}
      </LinkButton>
    );
  } else if (session.status !== 'loading' && variant !== 'auth-login') {
    action = (
      <LinkButton data-design-id="head:hd-login" to="/login" variant="primary">
        {t('auth.toLogin')}
      </LinkButton>
    );
  }
  return (
    <header
      className={cn(
        'z-sticky flex min-h-14 flex-wrap items-center gap-x-5 gap-y-1 px-4 py-2 tablet:px-6',
        overlay ? 'absolute inset-x-0 top-0' : 'border-b border-surface-border bg-surface-bg',
      )}
    >
      <Link
        data-design-id="head:hd-logo"
        to="/"
        className="flex items-center gap-2 rounded-md font-mono text-xl font-bold text-text-strong"
      >
        <span
          aria-hidden="true"
          className="grid size-7 place-items-center rounded-md bg-linear-to-br from-brand-primary to-brand-signal-2 text-md text-brand-on-primary"
        >
          M
        </span>
        {t('app.name')}
      </Link>
      <NavLink
        to="/about"
        className={({ isActive }) =>
          'rounded-md px-1 text-lg ' +
          (isActive ? 'font-semibold text-text-strong' : 'text-text-muted hover:text-text-strong')
        }
      >
        {t('publicHead.about')}
      </NavLink>
      <span className="ml-auto">{action}</span>
    </header>
  );
}
