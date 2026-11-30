import { Link, NavLink } from 'react-router';
import { useSession } from '../../features/foundation/auth';
import { t } from '../../shared/i18n/t';
import { LinkButton } from '../../shared/ui/base/link-button';

/**
 * 공개 머리 — 로그인 전 화면(공개 · 로그인 · 가입 · 활성화)이 함께 쓴다.
 * 로고(→ 첫 주소) · 「소개」 · [로그인]. 로그인했으면 [로그인] 자리에 [내 대시보드].
 * 로그인 화면에서는 [로그인]을 두지 않는다. 오른쪽 단추는 세션이 정해질 때까지 비워 둔다.
 * 가입은 머리에 두지 않는다 — 소개 본문의 시작 단추와 로그인 화면의 [가입] 링크로 간다.
 */
export function PublicHead({ variant }: { variant: 'public' | 'auth-login' | 'auth' }) {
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
      <LinkButton to="/login" variant="secondary">
        {t('auth.toLogin')}
      </LinkButton>
    );
  }
  return (
    <header className="flex min-h-12 flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2">
      <Link to="/" className="rounded-md font-mono text-xl font-bold text-text-strong">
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
