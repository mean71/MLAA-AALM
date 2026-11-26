import axios from 'axios';
import { toHttpError } from './http-error';

/**
 * 화면이 쓰는 HTTP 클라이언트는 이것 하나다. 실패는 모두 HttpError로 바뀌어 던져진다.
 * 로그인 쿠키를 함께 보낸다. 서버 주소와 위조 방지 값 싣기는 인증을 만들 때 정한다.
 */
export const client = axios.create({
  withCredentials: true,
  headers: { Accept: 'application/json, application/problem+json' },
});

client.interceptors.response.use(
  (response) => response,
  (error: unknown) => Promise.reject(toHttpError(error)),
);
