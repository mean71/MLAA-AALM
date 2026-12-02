import axios, { type InternalAxiosRequestConfig } from 'axios';
import { toHttpError } from './http-error';

/** 쓰기 요청마다 싣는 요청 번호 — 같은 요청을 다시 보낼 때 같은 값이라 두 번 적용되지 않는다 */
export const IDEMPOTENCY_HEADER = 'Idempotency-Key';

const READ_METHODS = new Set(['get', 'head', 'options']);

/** 쓰기 요청에 요청 번호가 없으면 하나 만든다. 이미 있으면(다시 보내기) 그대로 둔다 */
export function withIdempotencyKey(
  config: InternalAxiosRequestConfig,
  newKey: () => string = () => crypto.randomUUID(),
): InternalAxiosRequestConfig {
  const method = (config.method ?? 'get').toLowerCase();
  if (!READ_METHODS.has(method) && !config.headers.has(IDEMPOTENCY_HEADER)) {
    config.headers.set(IDEMPOTENCY_HEADER, newKey());
  }
  return config;
}

/**
 * 화면이 쓰는 HTTP 클라이언트는 이것 하나다. 실패는 모두 HttpError로 바뀌어 던져진다.
 * - 로그인 쿠키를 함께 보낸다
 * - 위조 방지: 서버가 내린 쿠키 XSRF-TOKEN의 값을 머리 X-XSRF-TOKEN으로 되돌려 보낸다.
 *   요청 때마다 쿠키를 새로 읽으므로 로그인 · 로그아웃 뒤 바뀐 값이 다음 쓰기에 실린다
 * - 쓰기 요청마다 요청 번호를 싣는다
 */
export const client = axios.create({
  withCredentials: true,
  xsrfCookieName: 'XSRF-TOKEN',
  xsrfHeaderName: 'X-XSRF-TOKEN',
  headers: { Accept: 'application/json, application/problem+json' },
});

client.interceptors.request.use((config) => withIdempotencyKey(config));

client.interceptors.response.use(
  (response) => response,
  (error: unknown) => Promise.reject(toHttpError(error)),
);
