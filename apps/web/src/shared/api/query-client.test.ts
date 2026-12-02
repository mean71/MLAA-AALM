import { expect, test } from 'vitest';
import { HttpError } from './http-error';
import { createQueryClient, shouldRetry } from './query-client';

function httpError(status: number): HttpError {
  return new HttpError({ status, code: null, title: '실패', detail: null, requestId: null });
}

test('끊김과 서버 오류만 두 번까지 다시 시도한다', () => {
  expect(shouldRetry(0, httpError(0))).toBe(true);
  expect(shouldRetry(1, httpError(503))).toBe(true);
  expect(shouldRetry(2, httpError(503))).toBe(false);
});

test('권한 · 없음 · 양식 오류 · 로그인 끝남은 다시 시도하지 않는다', () => {
  for (const status of [401, 403, 404, 409, 422, 429]) {
    expect(shouldRetry(0, httpError(status))).toBe(false);
  }
  expect(shouldRetry(0, new Error('모르는 실패'))).toBe(false);
});

test('조회는 열 때마다 최신을 읽고 쓰기는 다시 시도하지 않는다', () => {
  const options = createQueryClient().getDefaultOptions();
  expect(options.queries?.staleTime).toBe(0);
  expect(options.queries?.refetchOnWindowFocus).toBe(true);
  expect(options.mutations?.retry).toBe(false);
});
