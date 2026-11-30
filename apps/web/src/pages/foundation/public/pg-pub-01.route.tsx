import { AboutPage } from '../../../features/foundation/public';
import { t } from '../../../shared/i18n/t';

export const meta = () => [{ title: t('about.docTitle') }];

/** 서비스 소개 — 로그인하지 않고 첫 주소로 오면 여기 */
export default function AboutRoute() {
  return <AboutPage />;
}
