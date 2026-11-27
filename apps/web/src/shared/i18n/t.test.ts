import { expect, test } from 'vitest';
import { t } from './t';

test('키로 문구를 읽고 자리표를 채운다', () => {
  expect(t('common.retry')).toBe('다시 시도');
  expect(t('common.requestId', { id: 'abc' })).toBe('요청 번호 abc');
});

test('채울 값이 없는 자리표는 그대로 둔다', () => {
  expect(t('common.requestId', {})).toBe('요청 번호 {id}');
});
