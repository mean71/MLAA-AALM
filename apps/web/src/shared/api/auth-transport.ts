import { HttpError } from './http-error';

/**
 * 로그인이 끝났다는 응답(401)을 가로채 사건으로 알린다.
 * 덮개를 띄우고 조회 캐시를 비우는 일은 app 층이 한다 — shared는 app을 모른다.
 * HTTP 라이브러리를 가져오지 않는다: client.ts가 만든 인스턴스에 걸기만 한다.
 */
type Listener = (error: HttpError) => void;

const listeners = new Set<Listener>();

/** 스스로 로그아웃하는 중인가 — 그 뒤에 오는 401은 「쓰던 중에 끝남」이 아니다 */
let leaving = false;

/** 로그아웃을 시작한다 — 아직 끝나지 않은 조회가 401을 받아도 세션 끝남으로 알리지 않는다 */
export function beginSelfLogout(): void {
  leaving = true;
}

/** 로그아웃이 실패했거나 다시 로그인했다 — 401을 다시 세션 끝남으로 알린다 */
export function endSelfLogout(): void {
  leaving = false;
}

/** 세션 끝남 사건을 받는다. 돌려주는 함수를 부르면 그만 받는다 */
export function onSessionEnded(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** 응답 가로채기를 걸 수 있는 것 — 모양만 본다 */
export interface Interceptable {
  interceptors: {
    response: {
      use: (onOk: <T>(value: T) => T, onFail: (error: unknown) => Promise<never>) => unknown;
    };
  };
}

/** client.ts의 오류 정리 뒤에 건다 — 여기 오는 실패는 이미 HttpError다 */
export function attachAuthTransport(instance: Interceptable): void {
  instance.interceptors.response.use(
    (response) => response,
    (error: unknown) => {
      if (error instanceof HttpError && error.status === 401 && !leaving) {
        for (const listener of listeners) {
          listener(error);
        }
      }
      return Promise.reject(error);
    },
  );
}
