import { t } from '../../../../shared/i18n/t';
import { NavTabs } from '../../../../shared/ui/base/nav-tabs';

/** 소개 이동 줄 — 서비스 소개 · 기능 설명 · 시연 안내 세 화면이 같은 줄을 쓴다 */
export function AboutNav() {
  return (
    <NavTabs
      label={t('about.nav.label')}
      items={[
        { to: '/about', label: t('about.nav.about') },
        { to: '/about/features', label: t('about.nav.features') },
        { to: '/about/tour', label: t('about.nav.tour') },
      ]}
    />
  );
}
