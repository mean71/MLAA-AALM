import { expect, test, vi } from 'vitest';
import {
  attachAuthTransport,
  beginSelfLogout,
  endSelfLogout,
  onSessionEnded,
  type Interceptable,
} from './auth-transport';
import { HttpError } from './http-error';

/** 가로채기를 받아 두는 가짜 인스턴스 */
function fakeInstance() {
  let fail: ((error: unknown) => Promise<never>) | null = null;
  const instance: Interceptable = {
    interceptors: {
      response: {
        use: (_ok, onFail) => {
          fail = onFail;
          return 0;
        },
      },
    },
  };
  return { instance, fail: (error: unknown) => fail!(error) };
}

function httpError(status: number): HttpError {
  return new HttpError({ status, code: null, title: '실패', detail: null, requestId: null });
}

test('401이면 세션 끝남을 알리고 실패는 그대로 던진다', async () => {
  const { instance, fail } = fakeInstance();
  attachAuthTransport(instance);
  const listener = vi.fn();
  const stop = onSessionEnded(listener);

  const error = httpError(401);
  await expect(fail(error)).rejects.toBe(error);
  expect(listener).toHaveBeenCalledWith(error);

  stop();
  await expect(fail(httpError(401))).rejects.toBeInstanceOf(HttpError);
  expect(listener).toHaveBeenCalledTimes(1);
});

test('다른 실패는 알리지 않는다', async () => {
  const { instance, fail } = fakeInstance();
  attachAuthTransport(instance);
  const listener = vi.fn();
  const stop = onSessionEnded(listener);

  await expect(fail(httpError(403))).rejects.toBeInstanceOf(HttpError);
  await expect(fail(httpError(0))).rejects.toBeInstanceOf(HttpError);
  expect(listener).not.toHaveBeenCalled();
  stop();
});

test('스스로 로그아웃하는 중의 401은 세션 끝남으로 알리지 않고, 끝나면 다시 알린다', async () => {
  const { instance, fail } = fakeInstance();
  attachAuthTransport(instance);
  const listener = vi.fn();
  const stop = onSessionEnded(listener);

  beginSelfLogout();
  await expect(fail(httpError(401))).rejects.toBeInstanceOf(HttpError);
  expect(listener).not.toHaveBeenCalled();

  endSelfLogout();
  await expect(fail(httpError(401))).rejects.toBeInstanceOf(HttpError);
  expect(listener).toHaveBeenCalledTimes(1);
  stop();
});
