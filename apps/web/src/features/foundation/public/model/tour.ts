import type { MessageKey } from '../../../../shared/i18n/t';
import type { StatusTone } from '../../../../shared/ui/base/status-badge';
import { TOUR } from '../../../../shared/config/tour.generated';

export type TourData = typeof TOUR;
export type TourScreen = TourData['screens'][number];
export type FeatureKey = TourData['features'][number]['key'];
export type OpenWay = 'direct' | 'in-project' | 'from-list';
export type Who = 'pre-auth' | 'signed-in' | 'project-role' | 'org-admin';

/** 기능 묶음의 이름 · 할 수 있는 일 — 문장의 주인은 문구 사전, 보일지는 생성 자료 */
export const FEATURE_TEXT: Readonly<Record<FeatureKey, { name: MessageKey; items: MessageKey[] }>> =
  {
    account: {
      name: 'about.feature.account.name',
      items: ['about.feature.account.1', 'about.feature.account.2', 'about.feature.account.3'],
    },
    permission: {
      name: 'about.feature.permission.name',
      items: [
        'about.feature.permission.1',
        'about.feature.permission.2',
        'about.feature.permission.3',
      ],
    },
    records: {
      name: 'about.feature.records.name',
      items: ['about.feature.records.1', 'about.feature.records.2', 'about.feature.records.3'],
    },
    approval: {
      name: 'about.feature.approval.name',
      items: ['about.feature.approval.1', 'about.feature.approval.2', 'about.feature.approval.3'],
    },
    trace: {
      name: 'about.feature.trace.name',
      items: ['about.feature.trace.1', 'about.feature.trace.2'],
    },
    document: { name: 'about.feature.document.name', items: ['about.feature.document.1'] },
    audit: {
      name: 'about.feature.audit.name',
      items: ['about.feature.audit.1', 'about.feature.audit.2'],
    },
  };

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
};

/** 열린 화면을 기능 묶음 차례대로 나눈다 — 화면이 없는 묶음은 뺀다 */
export function screensByFeature(
  data: Pick<TourData, 'screens' | 'features'>,
): { key: FeatureKey; screens: TourScreen[] }[] {
  return data.features
    .map((f) => ({ key: f.key, screens: data.screens.filter((s) => s.feature === f.key) }))
    .filter((group) => group.screens.length > 0);
}

/** 기능 설명에 보일 묶음 — 그 묶음의 화면이 하나라도 열린 것만 */
export function openFeatures(data: Pick<TourData, 'features'>) {
  return data.features.filter((f) => f.open);
}

/** 설계만 된 화면이 하나도 없는가 */
export function allPlannedOpen(data: Pick<TourData, 'planned'>): boolean {
  return data.planned.groups.every((g) => g.titles.length === 0);
}
