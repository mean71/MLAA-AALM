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

test('칸별 오류와 다시 시도할 시각을 읽는다', async () => {
  const error = await caught(
    failing(
      422,
      {
        type: 'https://mlaa.dev/problems/value_check_failed',
        title: '입력을 확인해 주세요',
        status: 422,
        errors: [{ field: '/name', code: 'too_long', message: '이름이 너무 깁니다' }, { nope: 1 }],
      },
      { 'Retry-After': '30' },
    ),
  );

  expect(error.code).toBe('value_check_failed');
  expect(error.errors).toEqual([
    { field: '/name', code: 'too_long', message: '이름이 너무 깁니다' },
  ]);
  expect(error.retryAfterSeconds).toBe(30);
});

/** 요청을 받아 적고 성공으로 답하는 어댑터 */
function recording(seen: Array<{ method?: string; key: unknown }>): AxiosAdapter {
  return (config) => {
    seen.push({ method: config.method, key: config.headers.get('Idempotency-Key') });
    return Promise.resolve({ status: 204, statusText: '', data: null, headers: {}, config });
  };
}

test('쓰기 요청에는 요청 번호가 실리고 읽기에는 실리지 않는다', async () => {
  const seen: Array<{ method?: string; key: unknown }> = [];
  await client.get('/anything', { adapter: recording(seen) });
  await client.post('/anything', {}, { adapter: recording(seen) });

  expect(seen[0].key).toBeUndefined();
  expect(seen[1].key).toMatch(/^[0-9a-f-]{36}$/);
});

test('이미 있는 요청 번호는 바꾸지 않는다 — 다시 보낼 때 같은 값', async () => {
  const seen: Array<{ method?: string; key: unknown }> = [];
  await client.post(
    '/anything',
    {},
    { adapter: recording(seen), headers: { 'Idempotency-Key': 'same-key' } },
  );

  expect(seen[0].key).toBe('same-key');
});

test('위조 방지 쿠키와 머리 이름은 서버와 같다', () => {
  expect(client.defaults.xsrfCookieName).toBe('XSRF-TOKEN');
  expect(client.defaults.xsrfHeaderName).toBe('X-XSRF-TOKEN');
  expect(client.defaults.withCredentials).toBe(true);
});

test('최상위 code가 섞여 있어도 문제 type이 이유를 결정한다', async () => {
  const error = await caught(
    failing(409, { type: 'https://mlaa.dev/problems/version_conflict', code: 'not_visible' }, {}),
  );
  expect(error.code).toBe('version_conflict');
  expect((await caught(failing(422, { code: 'value_check_failed' }, {}))).code).toBeNull();
});
