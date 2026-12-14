import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { useLocation, useSearchParams, type SetURLSearchParams } from 'react-router';

interface Pending {
  /** 이 조건을 고른 화면의 경로 — 다른 화면에서는 보지 않는다 */
  path: string;
  /** 마지막으로 고른 조건 — 주소가 따라오기 전까지 화면은 이것을 본다 */
  next: URLSearchParams;
  /** 그 앞에 거쳐 온 주소들 — 주소가 아직 이 가운데 하나면 따라오는 중이다 */
  earlier: string[];
}

// 고른 조건은 한 곳에 둔다 — 화면과 그 안의 패널이 함께 이 훅을 써도 서로의 조건을 덮지 않는다
let waiting: Pending | null = null;
const listeners = new Set<() => void>();

function keep(value: Pending | null) {
  waiting = value;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) waiting = null;
  };
}

/**
 * 주소에 남기는 목록 조건 — useSearchParams 자리에 쓴다. 주소가 바뀌는 일은 화면 갱신보다 늦어서, 조건을 연달아
 * 바꾸면 앞 조건이 덮인다. 그래서 고른 조건을 곧바로 화면 값으로 삼고 다음 조건은 거기에 덧붙인다. 조회 열쇠가 바로
 * 바뀌므로 앞 조건의 요청은 조회 도구가 취소한다. 셋째 값은 주소가 아직 따라오는 중인지, 넷째 값은 이 화면에서 조건을
 * 한 번이라도 바꿨는지다(「적용 중」 표시에 쓴다).
 */
export function useConditionParams(): [URLSearchParams, SetURLSearchParams, boolean, boolean] {
  const [search, setSearch] = useSearchParams();
  const { pathname } = useLocation();
  const stored = useSyncExternalStore(subscribe, () => waiting);
  const pending = stored?.path === pathname ? stored : null;
  const [changed, setChanged] = useState(false);
  const now = search.toString();
  const following = pending !== null && pending.earlier.includes(now);
  const shown = following ? pending.next : search;

  // 따라왔거나 다른 곳으로 옮겨 갔으면 주소가 다시 기준이다
  useEffect(() => {
    if (pending && !following && waiting === pending) keep(null);
  }, [pending, following]);

  const set = useCallback<SetURLSearchParams>(
    (init, options) => {
      const value = typeof init === 'function' ? init(new URLSearchParams(shown)) : init;
      const next = value instanceof URLSearchParams ? value : toParams(value as ParamsInit);
      const text = next.toString();
      setChanged(true);
      keep(
        text === now
          ? null
          : {
              path: pathname,
              next,
              earlier: [
                ...(following ? [...pending.earlier, pending.next.toString()] : [now]),
              ].filter((one) => one !== text),
            },
      );
      setSearch(next, options);
    },
    [shown, now, following, pending, pathname, setSearch],
  );

  return [shown, set, following, changed];
}

type ParamsInit = string | [string, string][] | Record<string, string | string[]> | undefined;

/** useSearchParams가 받는 다른 꼴(글 · 쌍 · 묶음)을 한 꼴로 */
function toParams(value: ParamsInit) {
  if (value === undefined) return new URLSearchParams();
  if (typeof value === 'string' || Array.isArray(value)) return new URLSearchParams(value);
  return new URLSearchParams(
    Object.entries(value).flatMap(([key, item]) =>
      (Array.isArray(item) ? item : [item]).map((one): [string, string] => [key, one]),
    ),
  );
}
