import { expect, test } from 'vitest';
import { groupedSort, groupFilter, groupKey, groupName, readGrouping } from './requirement-groups';

test('묶기 — 모르는 값은 분류 목차, 서버 정렬은 묶음 열을 앞에', () => {
  expect(readGrouping(null)).toBe('toc');
  expect(readGrouping('area')).toBe('area');
  expect(readGrouping('모름')).toBe('toc');
  expect(groupedSort('toc', 'no')).toBe('req.class,req.group,no');
  expect(groupedSort('class', '-title')).toBe('req.class,-title');
  expect(groupedSort('area', 'no')).toBe('req.group,no');
});

test('묶음 열쇠 — 분류 목차는 기능만 기능 영역마다, 비기능 · 미정은 분류마다', () => {
  const fn = { 'req.class': '기능', 'req.group': 'a1' } as const;
  const nf = { 'req.class': '비기능', 'req.group': 'a1' } as const;
  expect(groupKey('toc', fn)).toBe('fa:a1');
  expect(groupKey('toc', nf)).toBe('class:비기능');
  expect(groupKey('toc', { 'req.group': 'a1' })).toBe('class:');
  expect(groupKey('class', fn)).toBe('class:기능');
  expect(groupKey('area', nf)).toBe('area:a1');
});

test('묶음 수의 거르기와 머리 이름', () => {
  expect(groupFilter('fa:a1')).toEqual({ class: '기능', area_id: 'a1' });
  expect(groupFilter('area:a1')).toEqual({ area_id: 'a1' });
  expect(groupFilter('class:비기능')).toEqual({ class: '비기능' });
  expect(groupFilter('class:')).toBe('unclassified');
  const title = (id: string) => (id === 'a1' ? '회원 관리' : undefined);
  expect(groupName('fa:a1', title)).toBe('회원 관리');
  expect(groupName('area:zz', title)).toBe('기능 영역 미정');
  expect(groupName('class:비기능', title)).toBe('비기능');
  expect(groupName('class:', title)).toBe('분류 미정');
});
