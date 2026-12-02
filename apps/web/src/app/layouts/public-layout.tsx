import type { ReactNode } from 'react';
import { Link, Outlet } from 'react-router';
import { useLegalDocument, useServiceNotice } from '../../features/foundation/public';
import { t } from '../../shared/i18n/t';
import { Icon } from '../../shared/ui/icon/icon';
import { PublicHead } from './public-head';

/**
 * 공개 바닥 — 운영 고지(운영 주체 · 제공 범위 · 운영 기간 · 문의 주소 — 서버 설정의 값)와
 * 서비스 상태(운영 고지에 주소가 있을 때만) · 이용약관 · 개인정보 처리방침.
 * 공개 화면과 로그인 전 화면(인증 틀)이 같이 쓴다. 값이 없는 줄은 빼고 그린다(지어내지 않는다).
 */
export function PublicFoot() {
  const notice = useLegalDocument('운영 고지');
  const service = useServiceNotice();
  const statusUrl = notice.data?.status_page_url;
  const info = service.data;
  const linkClass = 'rounded-md px-1 text-md text-text-muted hover:text-text-strong';
  const facts = [
    info?.operator ? t('publicFoot.operator', { value: info.operator }) : null,
    info?.scope ? t('publicFoot.scope', { value: info.scope }) : null,
    info?.period ? t('publicFoot.period', { value: info.period }) : null,
  ].filter((fact) => fact !== null);
  return (
    <footer className="flex flex-col gap-2 border-t border-surface-border px-4 py-4">
      {facts.length > 0 ? (
        <ul
          aria-label={t('publicFoot.notice')}
          className="flex flex-col gap-x-4 gap-y-1 text-md text-text-muted tablet:flex-row tablet:flex-wrap"
        >
          {facts.map((fact) => (
            <li key={fact} className="break-words">
              {fact}
            </li>
          ))}
        </ul>
      ) : null}
      <nav aria-label={t('publicFoot.label')}>
        <ul className="flex flex-wrap gap-x-4 gap-y-1">
          {info?.contact_email ? (
            <li>
              <a
                data-design-id="foot:ft-ask"
                href={'mailto:' + info.contact_email}
                className={linkClass}
              >
                {t('publicFoot.ask', { value: info.contact_email })}
              </a>
            </li>
          ) : null}
          {statusUrl ? (
            <li>
              <a
                data-design-id="foot:ft-status"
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
            <Link data-design-id="foot:ft-terms" to="/terms" className={linkClass}>
              {t('publicFoot.terms')}
            </Link>
          </li>
          <li>
            <Link data-design-id="foot:ft-privacy" to="/privacy" className={linkClass}>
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
    <PublicFrame>
      <div className="px-4 py-6 tablet:py-8">
        <Outlet />
      </div>
    </PublicFrame>
  );
}

/**
 * 공개 틀 — 머리 · 본문 · 바닥. 메인 페이지(로그인 전 첫 주소)는 본문 여백 없이 넓게 쓰고,
 * 서비스 설명 · 약관 화면은 여백을 둔다. overlay면 머리가 본문(첫 화면의 빛) 위에 떠 있다
 */
export function PublicFrame({
  children,
  overlay = false,
}: {
  children: ReactNode;
  overlay?: boolean;
}) {
  return (
    <div className="relative flex min-h-dvh flex-col bg-surface-bg">
      <PublicHead variant="public" overlay={overlay} />
      <main id="main" className="flex-1">
        {children}
      </main>
      <PublicFoot />
    </div>
  );
}
