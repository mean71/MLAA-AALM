import { expect, test, vi } from 'vitest';
import { formField, applyFormErrors } from './form-errors';
import { HttpError } from './http-error';

test('원천 속성의 점·배열 위치·JSON Pointer 이스케이프를 그대로 대응한다', () => {
  expect(
    formField('/field_values/aci_lines/0/aci.text', {
      '/field_values/aci_lines/*/aci.text': 'lines.*.text',
    }),
  ).toBe('lines.0.text');
  expect(formField('/field_values/req.class', { '/field_values/req.class': 'kind' })).toBe('kind');
  expect(formField('/a~1b/c~0d', { '/a~1b/c~0d': 'value' })).toBe('value');
  expect(
    formField('/field_values/aci_lines/-1/aci.text', {
      '/field_values/aci_lines/*/aci.text': 'lines.*.text',
    }),
  ).toBeNull();
  expect(formField('/unknown', { '/title': 'title' })).toBeNull();
});

test('연결된 칸만 오류로 표시하고 모르는 경로를 다른 칸에 붙이지 않는다', () => {
  const setError = vi.fn();
  const error = new HttpError({
    status: 422,
    code: 'value_check_failed',
    title: '실패',
    detail: null,
    requestId: null,
    errors: [
      { field: '/title', code: null, message: '이름을 확인해 주세요' },
      { field: '/unknown', code: null, message: '다른 오류' },
    ],
  });
  expect(applyFormErrors(error, setError, { '/title': 'title' })).toBe(1);
  expect(setError).toHaveBeenCalledWith('title', {
    type: 'server',
    message: '이름을 확인해 주세요',
  });
  expect(setError).toHaveBeenCalledTimes(1);
});
