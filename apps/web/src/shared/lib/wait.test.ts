import { expect, test } from 'vitest';

import { formatWait } from './wait';

test('[0019 16-3] 1분이 안 되는 기다림은 초로 보인다', () => {
  expect(formatWait(1)).toBe('1초');
  expect(formatWait(45)).toBe('45초');
  expect(formatWait(59)).toBe('59초');
});

test('[0019 16-3] 1분부터는 분으로 올려 보인다 — 알린 때보다 일찍 다시 하게 하지 않는다', () => {
  expect(formatWait(60)).toBe('1분');
  expect(formatWait(61)).toBe('2분');
  expect(formatWait(1800)).toBe('30분');
  expect(formatWait(3599)).toBe('1시간');
});

test('[0019 16-3] 1시간부터는 시간과 분으로 보인다', () => {
  expect(formatWait(3600)).toBe('1시간');
  expect(formatWait(3660)).toBe('1시간 1분');
  expect(formatWait(45_000)).toBe('12시간 30분');
  expect(formatWait(86_400)).toBe('24시간');
});
