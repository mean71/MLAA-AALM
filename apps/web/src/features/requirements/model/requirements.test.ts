import { expect, test } from 'vitest';

import { requirementState } from './requirements';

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
