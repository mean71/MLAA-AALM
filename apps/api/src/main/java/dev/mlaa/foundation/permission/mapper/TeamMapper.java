package dev.mlaa.foundation.permission.mapper;

import dev.mlaa.foundation.permission.domain.TeamMembershipRow;
import dev.mlaa.foundation.permission.domain.TeamRow;
import dev.mlaa.global.common.ListConditions;
import java.util.List;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.jspecify.annotations.Nullable;

/** 팀과 팀 소속 */
@Mapper
public interface TeamMapper {

  int countTeams(
      @Param("teamId") @Nullable UUID teamId,
      @Param("includeArchived") boolean includeArchived,
      @Param("conditions") ListConditions conditions);

  List<TeamRow> teams(
      @Param("teamId") @Nullable UUID teamId,
      @Param("includeArchived") boolean includeArchived,
      @Param("conditions") ListConditions conditions);

  /** 팀들의 소속 줄 */
  List<TeamMembershipRow> memberships(
      @Param("teamIds") List<UUID> teamIds, @Param("includeLeft") boolean includeLeft);

  @Nullable TeamRow teamForUpdate(@Param("teamId") UUID teamId);

  /** 보관하지 않은 팀 가운데 그 이름(나를 뺀) */
  boolean nameTaken(@Param("name") String name, @Param("exceptId") @Nullable UUID exceptId);

  /** 그 팀과 그 위로 이어지는 팀들의 ID(순환 검사) */
  List<UUID> selfAndAncestors(@Param("teamId") UUID teamId);

  void insertTeam(
      @Param("id") UUID id,
      @Param("organizationId") UUID organizationId,
      @Param("name") String name,
      @Param("parentId") @Nullable UUID parentId);

  void updateTeam(
      @Param("id") UUID id, @Param("name") String name, @Param("parentId") @Nullable UUID parentId);

  /** 떠나지 않은 같은 조직의 구성원인가 */
  boolean memberActive(@Param("memberId") UUID memberId);

  boolean openMembership(@Param("teamId") UUID teamId, @Param("memberId") UUID memberId);

  /** 팀의 지금 소속(뺀 때가 빈 줄) 수 */
  int openMemberships(@Param("teamId") UUID teamId);

  /** 보관하지 않은 하위 팀 수 */
  int openChildren(@Param("teamId") UUID teamId);

  /** 보관 시각을 남긴다 — 이미 보관한 팀이면 0 */
  int archive(@Param("teamId") UUID teamId);

  void insertMembership(
      @Param("id") UUID id,
      @Param("organizationId") UUID organizationId,
      @Param("teamId") UUID teamId,
      @Param("memberId") UUID memberId);

  /** 소속 줄을 잠그고 뺀 때를 읽는다 — 줄이 없으면 null, 지금 소속이면 false */
  @Nullable Boolean membershipLeftForUpdate(@Param("membershipId") UUID membershipId);

  int leave(@Param("membershipId") UUID membershipId);
}
