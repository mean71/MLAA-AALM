import { AxiosError, AxiosHeaders, type AxiosAdapter } from 'axios';
import { expect, test } from 'vitest';
import { client } from './client';
import { HttpError } from './http-error';

/** 서버 응답을 흉내 내는 어댑터 — 실패 응답을 그대로 던진다 */
function failing(status: number, data: unknown, headers: Record<string, string>): AxiosAdapter {
  return (config) =>
    Promise.reject(
      new AxiosError('실패', 'ERR_BAD_REQUEST', config, null, {
        status,
        statusText: '',
        data,
        headers: new AxiosHeaders(headers),
        config,
      }),
    );
}

async function caught(adapter: AxiosAdapter): Promise<HttpError> {
  try {
    await client.get('/anything', { adapter });
  } catch (error) {
    expect(error).toBeInstanceOf(HttpError);
    return error as HttpError;
  }
  throw new Error('실패해야 하는 호출이 성공했다');
}

test('문제 응답은 이유 코드·제목·요청 번호로 정리된다', async () => {
  const error = await caught(
    failing(
      404,
      { type: 'https://mlaa.dev/problems/not_visible', title: '찾을 수 없습니다', status: 404 },
      { 'X-Request-Id': '11111111-2222-3333-4444-555555555555' },
    ),
  );

  expect(error.status).toBe(404);
  expect(error.code).toBe('not_visible');
  expect(error.title).toBe('찾을 수 없습니다');
  expect(error.detail).toBeNull();
  expect(error.requestId).toBe('11111111-2222-3333-4444-555555555555');
});

test('계약에 없는 실패는 이유 코드 없이 상태만 남는다', async () => {
  const error = await caught(
    failing(500, { type: 'about:blank', title: 'Internal Server Error', status: 500 }, {}),
  );

  expect(error.status).toBe(500);
  expect(error.code).toBeNull();
  expect(error.requestId).toBeNull();
});

test('문제 응답 모양이 아닌 실패도 HttpError가 된다', async () => {
  const error = await caught(failing(502, '<html>Bad Gateway</html>', {}));

  expect(error.status).toBe(502);
  expect(error.code).toBeNull();
  expect(error.title).toContain('502');
});

test('응답을 받지 못하면 상태 0으로 남는다', async () => {
  const error = await caught((config) =>
    Promise.reject(new AxiosError('Network Error', 'ERR_NETWORK', config)),
  );

  expect(error.status).toBe(0);
  expect(error.code).toBeNull();
});
