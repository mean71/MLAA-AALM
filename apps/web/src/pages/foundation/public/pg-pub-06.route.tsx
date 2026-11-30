import { TourPage } from '../../../features/foundation/public';
import { t } from '../../../shared/i18n/t';

export const meta = () => [{ title: t('about.tour.docTitle') }];

/** 시연 안내 — 지금 열리는 화면 · 눌러 볼 것 · 따라 해 볼 흐름 · 설계만 된 화면 */
export default function TourRoute() {
  return <TourPage />;
}
