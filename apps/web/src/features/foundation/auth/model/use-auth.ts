import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import { getMeOptions } from '../../../../shared/api/generated/@tanstack/react-query.gen';
import { deleteAuthSessionsCurrent } from '../../../../shared/api/generated/sdk.gen';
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

/** 패스키 로그인 — 성공하면 앞 계정이 읽은 것을 모두 비우고 내 계정을 새로 읽는다 */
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
      queryClient.clear();
      await queryClient.fetchQuery(getMeOptions());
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
    try {
      await deleteAuthSessionsCurrent({ headers: writeHeaders(), throwOnError: true });
      queryClient.clear();
      return true;
    } catch {
      setFailed(true);
      return false;
    } finally {
      setBusy(false);
    }
  }, [queryClient]);

  return { logout, busy, failed };
}
