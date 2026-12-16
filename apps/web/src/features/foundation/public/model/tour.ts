import type { MessageKey } from '../../../../shared/i18n/t';
import type { StatusTone } from '../../../../shared/ui/base/status-badge';
import { TOUR } from '../../../../shared/config/tour.generated';

export type TourData = typeof TOUR;
export type TourScreen = TourData['screens'][number];
export type TourFeature = TourData['features'][number];
export type FeatureKey = TourFeature['key'];
export type OpenWay = 'direct' | 'in-project' | 'from-list';
export type Who = 'pre-auth' | 'signed-in' | 'project-role' | 'org-admin' | 'service-admin';

/** 여는 길의 낱말 */
export const OPEN_TEXT: Readonly<Record<Exclude<OpenWay, 'direct'>, MessageKey>> = {
  'in-project': 'about.tour.open.inProject',
  'from-list': 'about.tour.open.fromList',
};

/** 여는 사람의 낱말과 표지 톤 */
export const WHO_TEXT: Readonly<Record<Who, { label: MessageKey; tone: StatusTone }>> = {
  'pre-auth': { label: 'about.tour.who.preAuth', tone: 'neutral' },
  'signed-in': { label: 'about.tour.who.signedIn', tone: 'info' },
  'project-role': { label: 'about.tour.who.projectRole', tone: 'progress' },
  'org-admin': { label: 'about.tour.who.orgAdmin', tone: 'warning' },
  'service-admin': { label: 'about.tour.who.serviceAdmin', tone: 'warning' },
};

/** 열린 화면을 기능 묶음 차례대로 나눈다 — 화면이 없는 묶음은 뺀다 */
export function screensByFeature(
  data: Pick<TourData, 'screens' | 'features'>,
): { key: FeatureKey; name: string; screens: TourScreen[] }[] {
  return data.features
    .map((f) => ({
      key: f.key,
      name: f.name,
      screens: data.screens.filter((s) => s.feature === f.key),
    }))
    .filter((group) => group.screens.length > 0);
}

/** 기능 설명의 차례 — 지금 쓸 수 있는 묶음 먼저, 준비 중 묶음은 뒤에(각각 손 입력 차례대로) */
export function orderedFeatures(data: Pick<TourData, 'features'>): TourFeature[] {
  return [...data.features.filter((f) => f.open), ...data.features.filter((f) => !f.open)];
}

/** 그 묶음이 아직 열리지 않았는가 — 생성 자료로 계산(모르는 묶음이면 열린 것으로 보지 않는다) */
export function isPlanned(
  feature: FeatureKey | undefined,
  features: readonly { key: string; open: boolean }[] = TOUR.features,
): boolean {
  if (!feature) return false;
  return !features.find((f) => f.key === feature)?.open;
}

/** 설계만 된 화면이 하나도 없는가 */
export function allPlannedOpen(data: Pick<TourData, 'planned'>): boolean {
  return data.planned.groups.every((g) => g.titles.length === 0);
}
