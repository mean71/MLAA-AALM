import { useQuery } from '@tanstack/react-query';

import { getActionsOptions } from './generated/@tanstack/react-query.gen';

/**
 * 행위 이름 — 행위 ID → 세부 권한 사전의 이름. 사전은 조직마다 같고 거의 바뀌지 않아 한 번 읽어 둔다.
 * 실패하면 빈 표를 준다(이름 대신 ID가 그대로 보인다).
 */
export function useActionNames(): ReadonlyMap<string, string> {
  const actions = useQuery({
    ...getActionsOptions(),
    staleTime: Infinity,
    retry: false,
  });
  const names = new Map<string, string>();
  for (const item of actions.data?.items ?? []) {
    names.set(item.id, item.name);
  }
  return names;
}

/** 행위 칸의 글 — 사전에 이름이 있으면 이름, 없으면 ID 그대로 */
export function actionLabel(
  names: ReadonlyMap<string, string>,
  actionId: string | undefined | null,
  none: string,
): string {
  if (!actionId) return none;
  return names.get(actionId) ?? actionId;
}
