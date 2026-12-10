import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { t, type MessageKey } from '../../../../shared/i18n/t';
import { PageHead } from '../../../../shared/ui/page-head/page-head';
import { useSession } from '../model/session';

/** 내 계정의 면 — 프로필(처음 면) · 보안 설정. 주소의 tab 값으로 가른다 */
export type MeTab = 'profile' | 'security';

const KIND_LABEL: Readonly<Record<string, MessageKey>> = {
  소유자: 'account.kind.owner',
  작업: 'account.kind.issued',
  '서비스 관리자': 'account.kind.admin',
};

const TABS: ReadonlyArray<{ id: MeTab; to: string; label: MessageKey }> = [
  { id: 'profile', to: '/me', label: 'me.tab.profile' },
  { id: 'security', to: '/me?tab=security', label: 'me.tab.security' },
];

/** 내 계정 화면의 머리(제목 · 지금 쓰는 계정) + 면 고르기 — 두 면이 같이 쓴다 */
export function MeFrame({ tab, children }: { tab: MeTab; children: ReactNode }) {
  const { me } = useSession();
  return (
    <div className="mx-auto flex w-full max-w-240 flex-col">
      <PageHead title={t('me.title')} titleDesignId="PG-ME-01:title" />
      {me ? (
        <p data-design-id="PG-ME-01:d-acc" className="-mt-2 mb-4 text-md text-text-muted">
          {[
            me.member_name,
            me.kind && KIND_LABEL[me.kind] ? t(KIND_LABEL[me.kind]) : null,
            me.org_name,
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
      ) : null}
      <nav
        data-design-id="PG-ME-01:tabs"
        aria-label={t('me.tabs')}
        className="mb-6 border-b border-surface-border"
      >
        <ul className="flex flex-wrap">
          {TABS.map((item) => (
            <li key={item.id}>
              <Link
                to={item.to}
                aria-current={item.id === tab ? 'page' : undefined}
                className={
                  item.id === tab
                    ? 'block border-b-2 border-brand-primary px-3 py-2 font-semibold text-text-strong'
                    : 'block px-3 py-2 text-text-muted hover:text-text-strong'
                }
              >
                {t(item.label)}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      {children}
    </div>
  );
}
