import {
  postOrgTeamMembershipsMembershipIdLeave,
  postOrgTeams,
  postOrgTeamsTeamIdArchive,
  postOrgTeamsTeamIdMemberships,
  putOrgTeamsTeamId,
} from '../../../../shared/api/generated/sdk.gen';
import { writeHeaders } from '../../../../shared/api/write-headers';

export interface TeamInput {
  name: string;
  /** 상위 팀 — 비우면 상위 팀 없음 */
  parentId: string;
}

/** 팀 만들기 · 고치기 — 고칠 때 보내지 않은 상위 팀은 「상위 팀 없음」이다 */
export async function saveTeam(
  input: TeamInput,
  requestKey: string,
  teamId?: string,
): Promise<string> {
  const body = {
    name: input.name.trim(),
    ...(input.parentId ? { parent_id: input.parentId } : {}),
  };
  if (teamId) {
    const saved = await putOrgTeamsTeamId({
      headers: writeHeaders(requestKey),
      path: { team_id: teamId },
      body,
      throwOnError: true,
    });
    return saved.data.id;
  }
  const created = await postOrgTeams({
    headers: writeHeaders(requestKey),
    body,
    throwOnError: true,
  });
  return created.data.id;
}

/** 팀 보관 — 지우지 않고 보관 시각을 남긴다. 지금 구성원이나 보관하지 않은 하위 팀이 있으면 서버가 거부한다 */
export async function archiveTeam(teamId: string, requestKey: string) {
  await postOrgTeamsTeamIdArchive({
    headers: writeHeaders(requestKey),
    path: { team_id: teamId },
    throwOnError: true,
  });
}

/** 구성원을 팀에 넣는다 — 팀 소속 줄 하나가 생긴다 */
export async function joinTeam(teamId: string, memberId: string, requestKey: string) {
  await postOrgTeamsTeamIdMemberships({
    headers: writeHeaders(requestKey),
    path: { team_id: teamId },
    body: { member_id: memberId },
    throwOnError: true,
  });
}

/** 팀에서 뺀다 — 소속 줄은 뺀 때와 함께 남는다 */
export async function leaveTeam(membershipId: string, requestKey: string) {
  await postOrgTeamMembershipsMembershipIdLeave({
    headers: writeHeaders(requestKey),
    path: { membership_id: membershipId },
    body: {},
    throwOnError: true,
  });
}
