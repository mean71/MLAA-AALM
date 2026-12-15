import { expect, test } from 'vitest';

import {
  type CriteriaLine,
  lineOrderChoices,
  newCriteriaLine,
  requirementPriority,
  requirementState,
} from './requirements';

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

test('요구의 중요도 — 수용 기준 줄 중요도의 가장 높은 것. 줄의 우선순위는 조건이 아니고 업무 규칙은 세지 않음', () => {
  expect(requirementPriority([line('선택'), line('권장'), line('제외')])).toBe('권장');
  expect(requirementPriority([line('선택'), line('필수', 2)])).toBe('필수');
  expect(requirementPriority([line('권장', null)])).toBe('권장');
  expect(requirementPriority([line('필수', 1, '업무 규칙'), line('제외')])).toBe('제외');
  expect(requirementPriority([])).toBeUndefined();
  expect(requirementPriority(undefined)).toBeUndefined();
});

test('요구 상태 — 보류 · 폐기는 입력 값, 그 밖은 지금 버전이 승인본이면 승인 · 아니면 후보', () => {
  expect(requirementState({ version: 1, field_values: { 'req.status': '후보' } })).toBe('후보');
  expect(
    requirementState({ version: 2, approved_version: 2, field_values: { 'req.status': '후보' } }),
  ).toBe('승인');
  // 승인본이 앞선 버전에만 있으면 지금 버전은 승인이 아니다
  expect(
    requirementState({ version: 3, approved_version: 2, field_values: { 'req.status': '후보' } }),
  ).toBe('후보');
  expect(
    requirementState({ version: 2, approved_version: 2, field_values: { 'req.status': '보류' } }),
  ).toBe('보류');
  expect(
    requirementState({
      version: 1,
      approved_version: null,
      field_values: { 'req.status': '폐기' },
    }),
  ).toBe('폐기');
  expect(requirementState({ version: undefined })).toBe('후보');
});

test('줄의 우선순위 고를 거리 — 1 · 2 · 3, 그 밖의 순번을 이미 가진 줄은 그 값도 든다', () => {
  expect(lineOrderChoices(undefined)).toEqual(['1', '2', '3']);
  expect(lineOrderChoices(3)).toEqual(['1', '2', '3']);
  expect(lineOrderChoices(5)).toEqual(['1', '2', '3', '5']);
});

test('새 줄은 우선순위를 지어 넣지 않고 정리됨으로 보낸다', () => {
  const line = newCriteriaLine('한 줄');
  expect(line).not.toHaveProperty('aci.release');
  expect(line['aci.cleanup']).toBe('정리됨');
});
