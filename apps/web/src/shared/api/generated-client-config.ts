import { client } from './client';
import type { CreateClientConfig } from './generated/client.gen';

/**
 * 생성 클라이언트의 설정 — 생성 SDK가 우리 HTTP 클라이언트 하나를 쓰게 한다.
 * 그래서 생성 SDK의 호출에도 로그인 쿠키 · 위조 방지 머리 · 요청 번호 · 오류 정리가 그대로 걸린다.
 * 실패는 값으로 돌려주지 않고 던진다(HttpError) — 조회 캐시가 실패로 다룬다.
 */
export const createClientConfig: CreateClientConfig = (config) => ({
  ...config,
  axios: client,
  throwOnError: true,
});
