import { expect, test } from 'vitest';

import { type CriteriaLine, requirementPriority, requirementState } from './requirements';

const line = (
  moscow: string,
  release: number | null = 1,
  kind: '수용 기준' | '업무 규칙' = '수용 기준',
): CriteriaLine =>
  ({
    'aci.text': '조건',
    'aci.line_kind': kind,
    'aci.release': release,
    'aci.moscow': moscow,
    'aci.cleanup': '정리됨',
  }) as CriteriaLine;

test('우선순위 — 릴리스 1 수용 기준 줄 등급의 가장 높은 것, 업무 규칙 · 다른 릴리스 줄은 세지 않음', () => {
  expect(requirementPriority([line('선택'), line('권장'), line('제외')])).toBe('권장');
  expect(requirementPriority([line('선택'), line('필수', 2)])).toBe('선택');
  expect(requirementPriority([line('필수', 1, '업무 규칙'), line('제외')])).toBe('제외');
  expect(requirementPriority([line('필수', null)])).toBeUndefined();
  expect(requirementPriority([])).toBeUndefined();
  expect(requirementPriority(undefined)).toBeUndefined();
});

test('요구 상태 — 보류 · 폐기는 입력 값, 그 밖은 승인본이 있으면 승인 · 없으면 후보', () => {
  expect(requirementState({ field_values: { 'req.status': '후보' } })).toBe('후보');
  expect(requirementState({ approved_version: 2, field_values: { 'req.status': '후보' } })).toBe(
    '승인',
  );
  expect(requirementState({ approved_version: 2, field_values: { 'req.status': '보류' } })).toBe(
    '보류',
  );
  expect(requirementState({ approved_version: null, field_values: { 'req.status': '폐기' } })).toBe(
    '폐기',
  );
  expect(requirementState({})).toBe('후보');
});
