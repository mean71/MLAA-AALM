import { expect, test } from 'vitest';
import { HttpError } from '../../../../shared/api/http-error';
import { statusFromError } from './session';

function httpError(status: number): HttpError {
  return new HttpError({ status, code: null, title: '실패', detail: null, requestId: null });
}

test('401은 로그인하지 않음이다', () => {
  expect(statusFromError(httpError(401))).toBe('signed-out');
});

test('그 밖의 실패는 로그인 여부를 모른다 — 로그인 화면으로 보내지 않는다', () => {
  expect(statusFromError(httpError(0))).toBe('error');
  expect(statusFromError(httpError(503))).toBe('error');
  expect(statusFromError(new Error('x'))).toBe('error');
});
