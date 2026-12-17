import { describe, expect, test } from 'vitest';

import { areaLayers, layerLabel } from './area-layers';
import type { SubjectSummary } from './data-design';

const subject = (name: string, cross = 0): SubjectSummary => ({
  name,
  tables: 1,
  inner: 0,
  cross,
  states: {},
});

describe('영역 개요의 층', () => {
  const subjects = ['계정', '인증', '기록', '권한'].map((n) => subject(n));
  const links = [
    { from: '계정', to: '인증', count: 3 },
    { from: '인증', to: '기록', count: 2 },
    { from: '계정', to: '기록', count: 5 },
    { from: '기록', to: '계정', count: 1 },
    { from: '계정', to: '권한', count: 4 },
  ];

  test('참조되는 쪽이 위 — 층 = 위에서부터 가장 긴 길이', () => {
    const shape = areaLayers(subjects, links);
    expect(shape.layers).toEqual(
      [['계정'], ['인증', '권한'], ['기록']].map((l) => expect.arrayContaining(l)),
    );
    expect(shape.layerOf.get('기록')).toBe(2);
  });

  test('서로 참조하면 많은 쪽이 방향, 반대 방향 수를 남긴다', () => {
    const edge = areaLayers(subjects, links).edges.find(
      (e) => e.to === '기록' && e.from === '계정',
    )!;
    expect(edge.count).toBe(6);
    expect(edge.back).toBe(1);
  });

  test('건너뛰는 참조 — 다른 영역을 거쳐도 닿는 선', () => {
    const edges = areaLayers(subjects, links).edges;
    expect(edges.find((e) => e.from === '계정' && e.to === '기록')!.skip).toBe(true);
    expect(edges.find((e) => e.from === '계정' && e.to === '인증')!.skip).toBe(false);
  });

  test('고리가 있어도 끝난다', () => {
    const shape = areaLayers(
      [subject('가'), subject('나')],
      [
        { from: '가', to: '나', count: 1 },
        { from: '나', to: '가', count: 1 },
      ],
    );
    expect(shape.layers.flat().sort()).toEqual(['가', '나']);
  });

  test('층 이름 — 1층 기반 · 맨 아래 맨 끝', () => {
    expect([0, 1, 2].map((i) => layerLabel(i, 3))).toEqual(['1층 · 기반', '2층', '3층 · 맨 끝']);
  });
  test('셋이 도는 고리도 1층이 생긴다 — 관계가 많은 쪽이 위', () => {
    const shape = areaLayers(
      [subject('가'), subject('나'), subject('다')],
      [
        { from: '가', to: '나', count: 5 },
        { from: '나', to: '다', count: 4 },
        { from: '다', to: '가', count: 1 },
      ],
    );
    expect(shape.layers[0]).toEqual(['가']);
    expect(shape.layerOf.get('다')).toBe(2);
  });
});
