import { qOptions } from '../../../../shared/api/queries.generated';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useState } from 'react';

import { deleteAuthSessionsCurrent } from '../../../../shared/api/generated/sdk.gen';
import { beginSelfLogout, endSelfLogout } from '../../../../shared/api/auth-transport';
import { HttpError } from '../../../../shared/api/http-error';
import { problemShape } from '../../../../shared/api/problem-display';
import { writeHeaders } from '../../../../shared/api/write-headers';
import { loginWithPasskey } from './passkey';

/**
 * 로그인 실패를 화면에 보일 모양으로 줄인다.
 * 까닭을 가르지 않는다 — 계정이 없는지, 연결이 끊겼는지, 패스키가 맞지 않는지, 창을 닫았는지 모두 같은 실패다.
 * 속도 제한만 따로 알린다(다시 시도할 수 있는 때).
 */
export type LoginFailure = { kind: 'failed' } | { kind: 'rate-limited'; seconds: number | null };

export function loginFailure(error: unknown): LoginFailure {
  if (error instanceof HttpError && problemShape(error) === 'rate-limited') {
    return { kind: 'rate-limited', seconds: error.retryAfterSeconds };
  }
  return { kind: 'failed' };
}

/** 패스키 로그인 — 성공하면 읽어 둔 것을 버리고 내 계정을 새로 읽는다 */
export function useLogin(): {
  login: () => Promise<boolean>;
  busy: boolean;
  failure: LoginFailure | null;
} {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<LoginFailure | null>(null);

  const login = useCallback(async () => {
    setBusy(true);
    setFailure(null);
    try {
      await loginWithPasskey();
      // 내 계정 조회는 지우지 않고 다시 읽는다 — 지우면 그 조회를 보고 있던 배치 틀이 새 값을 받지 못해
      // 로그인하고도 로그인 화면에 머문다. 그 밖에 읽어 둔 것은 모두 버린다
      const meKey = qOptions('Q-0019-18', undefined).queryKey;
      queryClient.removeQueries({
        predicate: (query) => JSON.stringify(query.queryKey) !== JSON.stringify(meKey),
      });
      await queryClient.fetchQuery({ ...qOptions('Q-0019-18', undefined), staleTime: 0 });
      return true;
    } catch (error) {
      setFailure(loginFailure(error));
      return false;
    } finally {
      setBusy(false);
    }
  }, [queryClient]);

  return { login, busy, failure };
}

/** 로그아웃 — 지금 세션만 끝내고, 이 계정이 읽은 것을 모두 비운다. 끝내지 못하면 로그인한 채로 둔다 */
export function useLogout(): { logout: () => Promise<boolean>; busy: boolean; failed: boolean } {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const logout = useCallback(async () => {
    setBusy(true);
    setFailed(false);
    // 로그아웃하는 사이에 돌던 조회의 401이 「로그인이 끝났습니다」 덮개를 띄우지 않게 한다
    beginSelfLogout();
    try {
      await deleteAuthSessionsCurrent({ headers: writeHeaders(), throwOnError: true });
      queryClient.clear();
      return true;
    } catch {
      endSelfLogout();
      setFailed(true);
      return false;
    } finally {
      setBusy(false);
    }
  }, [queryClient]);

  return { logout, busy, failed };
}
