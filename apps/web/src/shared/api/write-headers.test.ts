import { expect, test } from 'vitest';
import { writeHeaders, xsrfToken } from './write-headers';

test('위조 방지 쿠키의 값을 읽는다 — 없으면 빈 글', () => {
  expect(xsrfToken('a=1; XSRF-TOKEN=abc%3D; b=2')).toBe('abc=');
  expect(xsrfToken('a=1')).toBe('');
});

test('요청 번호를 넘기면 그 값을 쓰고, 안 넘기면 새로 만든다', () => {
  expect(writeHeaders('same')['Idempotency-Key']).toBe('same');
  expect(writeHeaders()['Idempotency-Key']).toHaveLength(36);
});
