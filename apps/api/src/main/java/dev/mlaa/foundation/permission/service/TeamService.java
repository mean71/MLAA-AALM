package dev.mlaa.foundation.permission.service;

import dev.mlaa.foundation.audit.api.AuditLog;
import dev.mlaa.foundation.permission.domain.TeamMembershipRow;
import dev.mlaa.foundation.permission.domain.TeamRow;
import dev.mlaa.foundation.permission.dto.TeamDtos.Changed;
import dev.mlaa.foundation.permission.dto.TeamDtos.Membership;
import dev.mlaa.foundation.permission.dto.TeamDtos.MembershipCreate;
import dev.mlaa.foundation.permission.dto.TeamDtos.TeamItem;
import dev.mlaa.foundation.permission.dto.TeamDtos.TeamPage;
import dev.mlaa.foundation.permission.dto.TeamDtos.TeamWrite;
import dev.mlaa.foundation.permission.mapper.TeamMapper;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.DbScope;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.Ids;
import dev.mlaa.global.common.ListConditions;
import dev.mlaa.global.common.MlaaException;
import dev.mlaa.global.port.AuthorizationPort;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.jspecify.annotations.Nullable;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 팀 — 구성원의 소속을 묶는 단위. 팀은 권한을 갖지 않으므로 팀과 소속이 바뀌어도 권한 판정은 바뀌지 않는다.
 *
 * <p>팀에는 계정이 아니라 구성원을 넣는다. 소속은 지우지 않고 뺀 때를 적는다(이력). 팀 이름은 조직 안의 보관하지 않은 팀끼리 겹치지 않는다.
 */
@Service
public class TeamService {

  private static final String WRITE = "P-TEAM-WRITE";
  private static final Set<String> TEAM_SORT = Set.of("name", "archived_at");

  private final TeamMapper mapper;
  private final AuthorizationPort permissions;
  private final AuditLog audit;
  private final DbScope scope;

  TeamService(TeamMapper mapper, AuthorizationPort permissions, AuditLog audit, DbScope scope) {
    this.mapper = mapper;
    this.permissions = permissions;
    this.audit = audit;
    this.scope = scope;
  }

  @Transactional(readOnly = true)
  public TeamPage teams(
      CurrentAccount current,
      @Nullable UUID teamId,
      boolean includeArchived,
      boolean includeLeft,
      @Nullable String search,
      @Nullable List<String> filter,
      @Nullable String sort,
      @Nullable String group,
      int page,
      int size) {
    scope.organization(current.organizationId());
    permissions.require(current, "P-VIEW-META", null);
    ListConditions conditions =
        ListConditions.of(search, filter, sort, group, page, size, TEAM_SORT);
    List<TeamRow> teams = mapper.teams(teamId, includeArchived, conditions);
    Map<UUID, List<TeamMembershipRow>> memberships =
        teams.isEmpty()
            ? Map.of()
            : mapper.memberships(teams.stream().map(TeamRow::id).toList(), includeLeft).stream()
                .collect(Collectors.groupingBy(TeamMembershipRow::teamId));
    List<TeamItem> items =
        teams.stream()
            .map(t ->
                new TeamItem(
                    t.id(),
                    t.name(),
                    t.parentId(),
                    t.archivedAt(),
                    memberships.getOrDefault(t.id(), List.of()).stream()
                        .map(m ->
                            new Membership(
                                m.id(),
                                m.teamId(),
                                m.teamName(),
                                m.memberId(),
                                m.memberName(),
                                m.joinedAt(),
                                m.leftAt()))
                        .toList()))
            .toList();
    return new TeamPage(
        items,
        mapper.countTeams(teamId, includeArchived, conditions),
        conditions.page(),
        conditions.size());
  }

  @Transactional
  public Changed create(CurrentAccount current, TeamWrite request) {
    return AuditLog.attempt(audit, current, WRITE, null, () -> createWork(current, request));
  }

  private Changed createWork(CurrentAccount current, TeamWrite request) {
    scope.organization(current.organizationId());
    permissions.require(current, WRITE, null);
    String name = request.name().strip();
    UUID parentId = request.parentId();
    if (parentId != null) {
      requireParent(parentId);
    }
    requireFreeName(name, null);
    UUID id = Ids.next();
    try {
      mapper.insertTeam(id, current.organizationId(), name, parentId);
    } catch (DuplicateKeyException e) {
      throw nameTaken();
    }
    audit.allowed(current, WRITE, id);
    return new Changed(id);
  }

  @Transactional
  public Changed update(CurrentAccount current, UUID teamId, TeamWrite request) {
    return AuditLog.attempt(
        audit, current, WRITE, teamId, () -> updateWork(current, teamId, request));
  }

  private Changed updateWork(CurrentAccount current, UUID teamId, TeamWrite request) {
    scope.organization(current.organizationId());
    permissions.require(current, WRITE, null, teamId);
    TeamRow team = mapper.teamForUpdate(teamId);
    if (team == null) {
      throw new MlaaException(ErrorCode.NOT_VISIBLE);
    }
    String name = request.name().strip();
    UUID parentId = request.parentId();
    if (parentId != null) {
      if (parentId.equals(teamId) || mapper.selfAndAncestors(parentId).contains(teamId)) {
        throw MlaaException.field(
            ErrorCode.VALUE_CHECK_FAILED, "/parent_id", "자기 자신이나 자기 아래 팀은 상위 팀이 될 수 없습니다");
      }
      requireParent(parentId);
    }
    if (team.archivedAt() == null) {
      requireFreeName(name, teamId);
    }
    try {
      mapper.updateTeam(teamId, name, parentId);
    } catch (DuplicateKeyException e) {
      throw nameTaken();
    }
    audit.allowed(current, WRITE, teamId);
    return new Changed(teamId);
  }

  /** 팀 보관 — 지우지 않고 보관 시각을 남긴다. 지금 소속이 있으면 보관하지 못한다(빼고 나서 보관) */
  @Transactional
  public Changed archive(CurrentAccount current, UUID teamId) {
    return AuditLog.attempt(audit, current, WRITE, teamId, () -> archiveWork(current, teamId));
  }

  private Changed archiveWork(CurrentAccount current, UUID teamId) {
    scope.organization(current.organizationId());
    permissions.require(current, WRITE, null, teamId);
    TeamRow team = mapper.teamForUpdate(teamId);
    if (team == null) {
      throw new MlaaException(ErrorCode.NOT_VISIBLE);
    }
    if (team.archivedAt() != null) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "이미 보관한 팀입니다");
    }
    int members = mapper.openMemberships(teamId);
    if (members > 0) {
      throw new MlaaException(
          ErrorCode.VALUE_CHECK_FAILED, "구성원이 " + members + "명 있는 팀은 보관하지 못합니다 — 구성원을 뺀 뒤 보관해 주세요");
    }
    // 하위 팀이 남으면 그 상위가 보관된 팀이 된다 — 하위 팀을 먼저 보관하거나 옮긴다
    int children = mapper.openChildren(teamId);
    if (children > 0) {
      throw new MlaaException(
          ErrorCode.VALUE_CHECK_FAILED,
          "하위 팀이 " + children + "개 있는 팀은 보관하지 못합니다 — 하위 팀을 먼저 보관하거나 다른 팀 아래로 옮겨 주세요");
    }
    if (mapper.archive(teamId) != 1) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "이미 보관한 팀입니다");
    }
    audit.allowed(current, WRITE, teamId);
    return new Changed(teamId);
  }

  @Transactional
  public Changed addMember(CurrentAccount current, UUID teamId, MembershipCreate request) {
    return AuditLog.attempt(
        audit, current, WRITE, teamId, () -> addMemberWork(current, teamId, request));
  }

  private Changed addMemberWork(CurrentAccount current, UUID teamId, MembershipCreate request) {
    scope.organization(current.organizationId());
    permissions.require(current, WRITE, null, teamId);
    TeamRow team = mapper.teamForUpdate(teamId);
    if (team == null) {
      throw new MlaaException(ErrorCode.NOT_VISIBLE);
    }
    if (team.archivedAt() != null) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "보관된 팀에는 넣지 못합니다");
    }
    if (!mapper.memberActive(request.memberId())) {
      throw MlaaException.field(ErrorCode.VALUE_CHECK_FAILED, "/member_id", "구성원을 찾을 수 없습니다");
    }
    if (mapper.openMembership(teamId, request.memberId())) {
      throw alreadyIn();
    }
    UUID id = Ids.next();
    try {
      mapper.insertMembership(id, current.organizationId(), teamId, request.memberId());
    } catch (DuplicateKeyException e) {
      throw alreadyIn();
    }
    audit.allowed(current, WRITE, id);
    return new Changed(id);
  }

  @Transactional
  public Changed leave(CurrentAccount current, UUID membershipId) {
    return AuditLog.attempt(
        audit, current, WRITE, membershipId, () -> leaveWork(current, membershipId));
  }

  private Changed leaveWork(CurrentAccount current, UUID membershipId) {
    scope.organization(current.organizationId());
    permissions.require(current, WRITE, null, membershipId);
    Boolean left = mapper.membershipLeftForUpdate(membershipId);
    if (left == null) {
      throw new MlaaException(ErrorCode.NOT_VISIBLE);
    }
    if (left || mapper.leave(membershipId) == 0) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "이미 뺀 소속입니다");
    }
    audit.allowed(current, WRITE, membershipId);
    return new Changed(membershipId);
  }

  /** 상위 팀은 같은 조직의 보관되지 않은 팀 */
  private void requireParent(UUID parentId) {
    TeamRow parent = mapper.teamForUpdate(parentId);
    if (parent == null || parent.archivedAt() != null) {
      throw MlaaException.field(ErrorCode.VALUE_CHECK_FAILED, "/parent_id", "상위 팀을 찾을 수 없습니다");
    }
  }

  private void requireFreeName(String name, @Nullable UUID exceptId) {
    if (mapper.nameTaken(name, exceptId)) {
      throw nameTaken();
    }
  }

  private static MlaaException nameTaken() {
    return MlaaException.field(ErrorCode.VALUE_CHECK_FAILED, "/name", "같은 이름의 팀이 있습니다");
  }

  private static MlaaException alreadyIn() {
    return MlaaException.field(ErrorCode.VALUE_CHECK_FAILED, "/member_id", "이미 이 팀에 들어 있는 구성원입니다");
  }
}
