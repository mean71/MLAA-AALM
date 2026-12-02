import { Link } from 'react-router';
import { t } from '../../../../shared/i18n/t';
import { Icon } from '../../../../shared/ui/icon/icon';
import { useLegalDocument } from '../api/notice';

type Kind = '이용약관' | '개인정보 처리방침';

const PATHS: Record<Kind, string> = { 이용약관: '/terms', '개인정보 처리방침': '/privacy' };

/** 시행일 — 서비스 날짜(한국 시각) 연-월-일 */
export function serviceDay(value: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(value));
}

/** 시행 전인 게시 버전(가장 새것) — 없으면 null */
export function upcomingVersion(
  history: readonly { version: number; effective_at: string }[] | undefined,
  current: number,
  now = Date.now(),
): { version: number; effectiveAt: string } | null {
  const next = (history ?? [])
    .filter((h) => h.version > current && Date.parse(h.effective_at) > now)
    .sort((a, b) => b.version - a.version)[0];
  return next ? { version: next.version, effectiveAt: next.effective_at } : null;
}

function UpcomingLine({ kind }: { kind: Kind }) {
  const doc = useLegalDocument(kind);
  const next = doc.data ? upcomingVersion(doc.data.history, doc.data.version) : null;
  if (!next) return null;
  return (
    <li className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <Icon name="alert" size="sm" />
      <span>
        {t('legal.upcoming', { kind, version: next.version, date: serviceDay(next.effectiveAt) })}
      </span>
      <Link
        to={`${PATHS[kind]}?version=${next.version}`}
        className="font-semibold text-text-link underline"
      >
        {t('legal.upcoming.view')}
      </Link>
    </li>
  );
}

/**
 * 바뀔 약관 안내 — 이용약관 · 개인정보 처리방침에 시행 전인 게시 버전이 있으면 「바뀔 문서 — 버전 · 시행일」과 그 버전 보기 링크.
 * 없으면 아무것도 그리지 않는다. 로그인 화면이 쓴다.
 */
export function UpcomingLegalNotice() {
  return (
    <ul
      aria-label={t('legal.upcoming.label')}
      className="flex w-full max-w-(--mlaa-size-auth-form) flex-col gap-1 text-md text-text-default empty:hidden"
    >
      <UpcomingLine kind="이용약관" />
      <UpcomingLine kind="개인정보 처리방침" />
    </ul>
  );
}
