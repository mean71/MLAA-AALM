import { Link, Outlet } from 'react-router';
import { useLegalDocument } from '../../features/foundation/public';
import { t } from '../../shared/i18n/t';
import { Icon } from '../../shared/ui/icon/icon';
import { PublicHead } from './public-head';

/** 공개 바닥 — 서비스 상태(운영 고지에 주소가 있을 때만) · 이용약관 · 개인정보 처리방침 */
function PublicFoot() {
  const notice = useLegalDocument('운영 고지');
  const statusUrl = notice.data?.status_page_url;
  const linkClass = 'rounded-md px-1 text-md text-text-muted hover:text-text-strong';
  return (
    <footer className="border-t border-surface-border px-4 py-4">
      <nav aria-label={t('publicFoot.label')}>
        <ul className="flex flex-wrap gap-x-4 gap-y-1">
          {statusUrl ? (
            <li>
              <a
                href={statusUrl}
                target="_blank"
                rel="noreferrer"
                className={linkClass + ' inline-flex items-center gap-1'}
              >
                {t('publicFoot.status')}
                <Icon name="external" size="sm" />
              </a>
            </li>
          ) : null}
          <li>
            <Link to="/terms" className={linkClass}>
              {t('publicFoot.terms')}
            </Link>
          </li>
          <li>
            <Link to="/privacy" className={linkClass}>
              {t('publicFoot.privacy')}
            </Link>
          </li>
        </ul>
      </nav>
    </footer>
  );
}

/**
 * 배치 틀 — 공개(로그인 없이 여는 화면). 공개 머리 + 본문 + 공개 바닥, 문서 스크롤.
 * 세션 확인을 기다리지 않고 바로 그린다(머리 오른쪽 단추만 세션이 정해진 뒤에).
 */
export default function PublicLayout() {
  return (
    <div className="flex min-h-dvh flex-col bg-surface-bg">
      <PublicHead variant="public" />
      <main id="main" className="flex-1 px-4 py-6 tablet:py-8">
        <Outlet />
      </main>
      <PublicFoot />
    </div>
  );
}
