import type { ReactNode } from 'react';
import { Link, Outlet } from 'react-router';
import { useLegalDocument } from '../../features/foundation/public';
import { t } from '../../shared/i18n/t';
import { DocText } from '../../shared/ui/doc-text/doc-text';
import { Icon } from '../../shared/ui/icon/icon';
import { PublicHead } from './public-head';

/** 시행일 — 서비스 날짜(한국 시각) 연-월-일 */
function dayText(value: string): string {
  if (Number.isNaN(Date.parse(value))) return '';
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(value));
}

/**
 * 공개 바닥 — 운영 고지(운영 주체 · 문의 주소 · 제공 범위 · 운영 기간 — 서비스 관리자가 게시한 지금 버전의 본문)와
 * 서비스 상태(운영 고지에 주소가 있을 때만) · 이용약관 · 개인정보 처리방침.
 * 공개 화면과 로그인 전 화면(인증 틀)이 같이 쓴다. 게시한 운영 고지가 없으면 그 자리를 비운다(지어내지 않는다).
 */
export function PublicFoot() {
  const notice = useLegalDocument('운영 고지');
  const statusUrl = notice.data?.status_page_url;
  // 본문이 있는 버전만 그린다(응답이 비거나 모양이 다르면 그 자리를 비운다)
  const doc = typeof notice.data?.body === 'string' && notice.data.body.trim() ? notice.data : null;
  const linkClass = 'rounded-md px-1 text-md text-text-muted hover:text-text-strong';
  return (
    <footer className="flex flex-col gap-3 border-t border-surface-border px-4 py-4">
      {doc ? (
        <section
          aria-label={t('publicFoot.notice')}
          className="flex max-w-(--mlaa-size-content-max) flex-col gap-1 text-md text-text-muted"
        >
          <DocText text={doc.body} className="gap-1" />
          <p className="text-sm text-text-subtle">
            {t('publicFoot.noticeVersion', {
              version: doc.version,
              date: dayText(doc.effective_at),
            })}
          </p>
        </section>
      ) : null}
      <nav aria-label={t('publicFoot.label')}>
        <ul className="flex flex-wrap gap-x-4 gap-y-1">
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
