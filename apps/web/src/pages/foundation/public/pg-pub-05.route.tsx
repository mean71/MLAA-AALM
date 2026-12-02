import { FeaturesPage } from '../../../features/foundation/public';
import { t } from '../../../shared/i18n/t';

export const meta = () => [{ title: t('about.features.docTitle') }];

/** 기능 설명 — 지금 쓸 수 있는 기능 묶음 */
export default function FeaturesRoute() {
  return <FeaturesPage />;
}
