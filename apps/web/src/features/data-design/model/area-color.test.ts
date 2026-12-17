import { describe, expect, test } from 'vitest';
import { areaColor, tableTypeColor } from './area-color';

describe('분류 색 배정', () => {
  test('영역 이름 가나다 차례로 1부터 — 같은 자료면 같은 색, 10을 넘으면 되풀이', () => {
    const names = Array.from({ length: 12 }, (_, i) => `영역${String(i).padStart(2, '0')}`);
    expect(areaColor('영역00', names)).toBe('var(--mlaa-color-category-1)');
    expect(areaColor('영역09', [...names].reverse())).toBe('var(--mlaa-color-category-10)');
    expect(areaColor('영역10', names)).toBe('var(--mlaa-color-category-1)');
  });
  test('테이블 유형마다 띠 색 — 모르는 유형은 흐린 글 색', () => {
    expect(tableTypeColor('기본')).toBe('var(--mlaa-color-chart-progress)');
    expect(tableTypeColor(undefined)).toBe('var(--mlaa-color-text-muted)');
  });
});
