import { HttpError } from '../../../../shared/api/http-error';
import { problemShape } from '../../../../shared/api/problem-display';
import { errorMessage } from '../../../../shared/ui/state/state-panel';

/**
 * 쓰기가 거부됐을 때 보일 까닭 — 서버가 준 까닭(문제 응답의 자세한 글, 없으면 제목)을 그대로 보인다.
 * 연결이 끊겼거나 너무 잦으면 공통 안내를 쓰고, 그 밖의 실패는 화면이 준 글을 쓴다.
 */
export function serverReason(error: unknown, fallback: string): string {
  if (!(error instanceof HttpError)) {
    return fallback;
  }
  const shape = problemShape(error);
  if (shape === 'disconnected' || shape === 'rate-limited') {
    return errorMessage(error);
  }
  if (error.status >= 400 && error.status < 500) {
    return error.detail ?? error.title;
  }
  return fallback;
}

/** 다시 보내도 같은 결과를 받는 실패인가 — 응답을 받지 못했으면 같은 요청 번호로 다시 보낸다 */
export function keepsRequestKey(error: unknown): boolean {
  return !(error instanceof HttpError) || error.status === 0;
}

/** 쓰기 권한 — true · false, 확인하지 못했으면 null, 아직 읽는 중이면 undefined(까닭 없이 꺼 둔다) */
export type Permission = boolean | null | undefined;

export function permission(
  permissions: { isError: boolean; data?: { actions: readonly string[] } },
  action: string,
): Permission {
  if (permissions.data) {
    return permissions.data.actions.includes(action);
  }
  return permissions.isError ? null : undefined;
}
