import { t } from '../../../../shared/i18n/t';

/** 로그인 — 화면 제목만 있다. 패스키 로그인은 가입 · 로그인 조각에서 채운다 */
export function LoginPage() {
  return <h1 className="text-2xl font-bold text-text-strong">{t('page.login.title')}</h1>;
}
