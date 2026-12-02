import { useQ } from '../../../../shared/api/queries.generated';

import { useState } from 'react';
import { attachAuthTransport } from '../../../../shared/api/auth-transport';
import { client } from '../../../../shared/api/client';

import type { GetMeResponse } from '../../../../shared/api/generated/types.gen';
import { HttpError } from '../../../../shared/api/http-error';

// 로그인이 끝났다는 응답을 사건으로 알리게 한다 — 한 번만 건다
attachAuthTransport(client);

/** 지금 쓰는 계정 */
export type Me = GetMeResponse;

/**
 * 서비스 관리자 계정인가 — 운영 조직 안의 서비스 관리자 전용 계정. 서비스 관리 입구는 이 계정 종류에만 열린다.
 * 편의 판정이다: 서비스 관리 행위는 서버가 호출마다 판정한다.
 */
export function isServiceAdmin(me: Me | null): boolean {
  return me?.kind === '서비스 관리자';
}

export interface Session {
  /**
   * - loading: 세션을 확인하는 중(새로 고친 직후)
   * - signed-in: 로그인함
   * - signed-out: 로그인하지 않음
   * - error: 확인하지 못함(끊김 등) — 로그인 여부를 모른다
   */
  status: 'loading' | 'signed-in' | 'signed-out' | 'error';
  me: Me | null;
  error: unknown;
  retry: () => void;
  retrying: boolean;
}

/** 실패에서 세션 상태를 고른다 — 로그인하지 않음(401)과 확인하지 못함을 가른다 */
export function statusFromError(error: unknown): 'signed-out' | 'error' {
  return error instanceof HttpError && error.status === 401 ? 'signed-out' : 'error';
}

/**
 * 세션 — 내 계정 조회 하나로 로그인 여부를 안다(쿠키는 화면 코드가 읽지 못한다).
 * 한 번 읽은 계정은 다시 읽기가 실패해도 그대로 둔다: 쓰던 중 로그인이 끝나면
 * 보던 화면을 지우지 않고 그 위에 덮개를 띄우기 때문이다.
 * 한 번 정해진 「로그인하지 않음 · 확인하지 못함」도 다시 읽는 동안 그대로 둔다:
 * 창에 초점이 돌아와 다시 읽을 때 화면을 「읽는 중」으로 갈아 끼우면
 * 가입 · 활성화 화면이 내려갔다 올라와 넣던 값과 단계가 사라진다.
 */
export function useSession(): Session {
  const query = useQ('Q-0019-18', undefined, { retry: false });
  const retry = () => void query.refetch();
  // 마지막으로 정해진 상태(계정이 없을 때) — 렌더 중에 맞춘다
  const [settled, setSettled] = useState<'signed-out' | 'error' | null>(null);
  const now = query.data ? null : query.isPending ? settled : statusFromError(query.error);
  if (now !== settled) {
    setSettled(now);
  }

  if (query.data) {
    return { status: 'signed-in', me: query.data, error: null, retry, retrying: false };
  }
  if (query.isPending) {
    return settled
      ? { status: settled, me: null, error: null, retry, retrying: true }
      : { status: 'loading', me: null, error: null, retry, retrying: false };
  }
  return {
    status: statusFromError(query.error),
    me: null,
    error: query.error,
    retry,
    retrying: query.isFetching,
  };
}
