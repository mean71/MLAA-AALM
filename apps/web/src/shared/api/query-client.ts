import { QueryClient } from '@tanstack/react-query';
import { HttpError } from './http-error';

/** 끊김(응답 없음 · 서버 오류)만 다시 시도한다 — 권한 · 없음 · 양식 오류는 다시 해도 같다 */
export function shouldRetry(failureCount: number, error: unknown): boolean {
  if (failureCount >= 2) {
    return false;
  }
  return error instanceof HttpError && (error.status === 0 || error.status >= 500);
}

/**
 * 조회 캐시 기본 정책 — 화면과 시험이 같은 것을 쓴다.
 * - 열 때마다 최신을 읽는다(staleTime 0), 창에 초점이 돌아오면 다시 읽는다
 * - 쓰기는 다시 시도하지 않는다(다시 보내기는 같은 요청 번호로, 화면이 정한다)
 * - 서버 상태를 브라우저 저장소에 남기지 않는다
 */
export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: { staleTime: 0, refetchOnWindowFocus: true, retry: shouldRetry },
      mutations: { retry: false },
    },
  });
}
