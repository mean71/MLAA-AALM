import { TOUR } from '../../../../../shared/config/tour.generated';
import { t } from '../../../../../shared/i18n/t';
import { StatusBadge } from '../../../../../shared/ui/base/status-badge';
import { isPlanned, type FeatureKey } from '../../model/tour';

/** 준비 중 표지 — 아직 열리지 않은 묶음에만, 작게 */
export function Planned({
  feature,
  features = TOUR.features,
}: {
  feature?: FeatureKey;
  features?: Parameters<typeof isPlanned>[1];
}) {
  if (!isPlanned(feature, features)) return null;
  return <StatusBadge tone="neutral">{t('about.state.planned')}</StatusBadge>;
}
