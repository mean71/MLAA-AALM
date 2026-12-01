import type { GetOrgTeamsResponse } from '../../../../shared/api/generated/types.gen';
import { zPostOrgTeamsBody } from '../../../../shared/api/generated/zod.gen';

/** 팀 하나 */
export type Team = GetOrgTeamsResponse['items'][number];

/** 팀 표의 한 줄 — 상위 팀 아래에 들여 쓸 깊이를 함께 가진다 */
export interface TeamLine {
  team: Team;
  depth: number;
  parentName: string | null;
  /** 지금 들어 있는(뺀 때가 빈) 구성원 수 */
  members: number;
  /** 이 쪽에 보이는 보관하지 않은 하위 팀 수 — 다른 쪽에 있는 하위 팀은 서버가 보관 때 거부한다 */
  children: number;
}

/** 지금 들어 있는 소속 — 뺀 때가 빈 줄 */
export function currentMemberships(team: Team): Team['memberships'] {
  return team.memberships.filter((membership) => !membership.left_at);
}

/**
 * 팀 표의 줄 — 상위 팀이 있으면 그 아래에 들여 쓴다.
 * 이 쪽에 상위 팀이 없으면(다른 쪽에 있음) 맨 위 줄로 둔다. 같은 깊이 안의 차례는 받은 차례(서버 정렬) 그대로.
 */
export function teamLines(teams: readonly Team[]): TeamLine[] {
  const byId = new Map(teams.map((team) => [team.id, team]));
  const children = new Map<string, Team[]>();
  const roots: Team[] = [];
  for (const team of teams) {
    if (team.parent_id && byId.has(team.parent_id) && team.parent_id !== team.id) {
      children.set(team.parent_id, [...(children.get(team.parent_id) ?? []), team]);
    } else {
      roots.push(team);
    }
  }
  const lines: TeamLine[] = [];
  const seen = new Set<string>();
  const walk = (team: Team, depth: number) => {
    if (seen.has(team.id)) {
      return;
    }
    seen.add(team.id);
    lines.push({
      team,
      depth,
      parentName: team.parent_id ? (byId.get(team.parent_id)?.name ?? null) : null,
      members: currentMemberships(team).length,
      children: (children.get(team.id) ?? []).filter((child) => !child.archived_at).length,
    });
    for (const child of children.get(team.id) ?? []) {
      walk(child, depth + 1);
    }
  };
  roots.forEach((team) => walk(team, 0));
  // 순환으로 어디에도 닿지 않은 줄도 빠뜨리지 않는다
  teams.filter((team) => !seen.has(team.id)).forEach((team) => walk(team, 0));
  return lines;
}

/** 상위 팀으로 고를 수 있는 팀 — 자기와 자기 아래 팀, 보관한 팀은 뺀다 */
export function parentChoices(teams: readonly Team[], selfId: string | null): Team[] {
  if (!selfId) {
    return teams.filter((team) => !team.archived_at);
  }
  const below = new Set<string>([selfId]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const team of teams) {
      if (team.parent_id && below.has(team.parent_id) && !below.has(team.id)) {
        below.add(team.id);
        grew = true;
      }
    }
  }
  return teams.filter((team) => !below.has(team.id) && !team.archived_at);
}

const TEAM = zPostOrgTeamsBody.shape;

export function validTeamName(value: string): boolean {
  return TEAM.name.safeParse(value.trim()).success;
}
