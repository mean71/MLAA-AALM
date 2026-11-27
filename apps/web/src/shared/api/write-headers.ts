import { IDEMPOTENCY_HEADER } from './client';

const XSRF_COOKIE = 'XSRF-TOKEN';

/** 서버가 내린 위조 방지 쿠키의 지금 값 — 없으면 빈 글 */
export function xsrfToken(cookie: string = document.cookie): string {
  for (const part of cookie.split(';')) {
    const [name, ...rest] = part.trim().split('=');
    if (name === XSRF_COOKIE) {
      return decodeURIComponent(rest.join('='));
    }
  }
  return '';
}

/**
 * 쓰기 요청의 머리 — 요청 번호와 위조 방지 값.
 * 요청 번호를 넘기면 그 값을 쓴다: 같은 요청을 다시 보낼 때는 처음 만든 번호를 넘긴다.
 */
export function writeHeaders(requestKey: string = crypto.randomUUID()) {
  return { [IDEMPOTENCY_HEADER]: requestKey, 'X-XSRF-TOKEN': xsrfToken() } as const;
}
