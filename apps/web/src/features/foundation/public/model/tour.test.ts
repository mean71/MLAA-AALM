import { expect, test } from 'vitest';
import { TOUR } from '../../../../shared/config/tour.generated';
import {
  allPlannedOpen,
  featureState,
  orderedFeatures,
  screensByFeature,
  type TourData,
} from './tour';

const data = {
  screens: [
    { id: 'A', feature: 'records' },
    { id: 'B', feature: 'account' },
    { id: 'C', feature: 'records' },
  ],
  features: [
    { key: 'agent', name: '에이전트', items: ['연결'], open: false, anchor: null },
    { key: 'account', name: '계정', items: ['가입'], open: true, anchor: 'account' },
    { key: 'trace', name: '추적', items: ['재확인'], open: true, anchor: 'records' },
    { key: 'records', name: '기록', items: ['버전'], open: true, anchor: 'records' },
  ],
  planned: { total: 2, open: 2, groups: [{ name: '요구', total: 2, open: 2, titles: [] }] },
} as unknown as TourData;

test('열린 화면을 기능 묶음 차례로 나누고 화면이 없는 묶음은 뺀다', () => {
  expect(screensByFeature(data).map((g) => [g.name, g.screens.map((s) => s.id)])).toEqual([
    ['계정', ['B']],
    ['기록', ['A', 'C']],
  ]);
});

test('기능 설명은 지금 쓸 수 있는 묶음을 먼저, 준비 중 묶음을 뒤에 둔다', () => {
  expect(orderedFeatures(data).map((f) => f.key)).toEqual(['account', 'trace', 'records', 'agent']);
});

test('묶음 상태 표지는 글자로 가른다', () => {
  expect(featureState({ open: true })).toEqual({
    label: 'about.state.available',
    tone: 'success',
  });
  expect(featureState({ open: false })).toEqual({ label: 'about.state.planned', tone: 'neutral' });
});

test('설계만 된 화면이 0이면 모두 열림', () => {
  expect(allPlannedOpen(data)).toBe(true);
  expect(allPlannedOpen(TOUR)).toBe(false);
});

test('생성 자료에 지금 쓸 수 있는 묶음과 준비 중 묶음이 모두 있다', () => {
  expect(TOUR.features.some((f) => f.open)).toBe(true);
  expect(TOUR.features.some((f) => !f.open)).toBe(true);
});
