import { expect, test } from 'vitest';
import { TOUR } from '../../../../shared/config/tour.generated';
import {
  FEATURE_TEXT,
  allPlannedOpen,
  openFeatures,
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
    { key: 'account', open: true, anchor: 'account' },
    { key: 'trace', open: true, anchor: 'records' },
    { key: 'records', open: true, anchor: 'records' },
    { key: 'document', open: false, anchor: null },
  ],
  planned: { total: 2, open: 2, groups: [{ name: '요구', total: 2, open: 2, titles: [] }] },
} as unknown as TourData;

test('열린 화면을 기능 묶음 차례로 나누고 화면이 없는 묶음은 뺀다', () => {
  expect(screensByFeature(data).map((g) => [g.key, g.screens.map((s) => s.id)])).toEqual([
    ['account', ['B']],
    ['records', ['A', 'C']],
  ]);
});

test('기능 설명에는 열린 묶음만', () => {
  expect(openFeatures(data).map((f) => f.key)).toEqual(['account', 'trace', 'records']);
});

test('설계만 된 화면이 0이면 모두 열림', () => {
  expect(allPlannedOpen(data)).toBe(true);
  expect(allPlannedOpen(TOUR)).toBe(false);
});

test('생성 자료의 묶음마다 이름과 문장이 있다', () => {
  for (const f of TOUR.features) expect(FEATURE_TEXT[f.key].items.length).toBeGreaterThan(0);
});
