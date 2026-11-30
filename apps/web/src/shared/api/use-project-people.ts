import { useQ } from './queries.generated';

/**
 * 프로젝트를 볼 수 있는 계정의 표시 이름 — 계정 ID → 구성원 이름.
 * 같은 계정이 역할마다 여러 줄로 오므로 처음 이름 하나만 둔다. 실패하면 빈 표를 준다(이름 대신 짧은 계정 번호가 보인다).
 */
export function useProjectPeople(projectId: string | undefined): ReadonlyMap<string, string> {
  const members = useQ(
    'Q-0019-19',
    { path: { project_id: projectId ?? '' } },
    { enabled: !!projectId, retry: false },
  );
  const names = new Map<string, string>();
  for (const row of members.data?.items ?? []) {
    if (row.id && row.member_name && !names.has(row.id)) {
      names.set(row.id, row.member_name);
    }
  }
  return names;
}

/** 사람 칸의 글 — 이름이 있으면 이름, 없으면 「계정 · 앞 여덟 글자」 */
export function personLabel(
  names: ReadonlyMap<string, string>,
  accountId: string | undefined | null,
  meId?: string,
): string {
  if (!accountId) {
    return '해당 없음';
  }
  const name = names.get(accountId) ?? `계정 ${accountId.slice(0, 8)}`;
  return accountId === meId ? `${name}(나)` : name;
}
