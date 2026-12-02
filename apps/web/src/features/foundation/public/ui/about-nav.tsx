import { t } from '../../../../shared/i18n/t';
import { NavTabs } from '../../../../shared/ui/base/nav-tabs';

/** 서비스 설명의 탭 — 기능 설명(기본) · 시연 안내 */
export function AboutNav() {
  return (
    <NavTabs
      label={t('about.nav.label')}
      items={[
        { to: '/about', label: t('about.nav.features') },
        { to: '/about/tour', label: t('about.nav.tour') },
      ]}
    />
  );
}
