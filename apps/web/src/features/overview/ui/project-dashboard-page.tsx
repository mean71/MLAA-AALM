import { t } from '../../../shared/i18n/t';
import { PageHead } from '../../../shared/ui/page-head/page-head';

/** 프로젝트 대시보드 — 화면 머리만 있다. 내용은 프로젝트 조각에서 채운다 */
export function ProjectDashboardPage() {
  return <PageHead title={t('page.projectDashboard.title')} />;
}
