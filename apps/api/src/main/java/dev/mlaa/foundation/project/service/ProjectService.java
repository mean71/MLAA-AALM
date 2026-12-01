package dev.mlaa.foundation.project.service;

import dev.mlaa.foundation.audit.api.AuditLog;
import dev.mlaa.foundation.project.dto.ProjectDtos.Created;
import dev.mlaa.foundation.project.dto.ProjectDtos.MemberItem;
import dev.mlaa.foundation.project.dto.ProjectDtos.MemberPage;
import dev.mlaa.foundation.project.dto.ProjectDtos.ProjectCreate;
import dev.mlaa.foundation.project.dto.ProjectDtos.ProjectItem;
import dev.mlaa.foundation.project.dto.ProjectDtos.ProjectPage;
import dev.mlaa.foundation.project.mapper.ProjectMapper;
import dev.mlaa.foundation.records.api.RecordAccess;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.DbScope;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.Ids;
import dev.mlaa.global.common.ListConditions;
import dev.mlaa.global.common.MlaaException;
import dev.mlaa.global.port.AuthorizationPort;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 프로젝트 — 만들기와 목록.
 *
 * <p>새 프로젝트는 만든 사람과 따로 역할을 받은 사람, 조직 범위의 보기 권한이 있는 계정만 본다. 프로젝트는 소유자 계정이나 프로젝트 만들기 권한을 받은 업무 계정이
 * 만든다. 만든 업무 계정은 그 프로젝트의 관리 역할을 저절로 받는다 — 소유자 계정은 받지 않는다(소유자 계정은 프로젝트를 만들고 역할을 주지만 프로젝트 안의 내용 작업은
 * 하지 않는다). 만들 때 기록 종류 규칙과 번호 발급 줄을 함께 넣는다.
 */
@Service
public class ProjectService {

  /** 프로젝트 목록에서 정렬할 수 있는 열 */
  private static final Set<String> PROJECT_SORT = Set.of("name", "type");

  private static final Set<String> TYPES = Set.of("공공", "제품 회사");

  private final ProjectMapper mapper;
  private final AuthorizationPort permissions;
  private final AuditLog audit;
  private final DbScope scope;
  private final RecordAccess records;

  ProjectService(
      ProjectMapper mapper,
      AuthorizationPort permissions,
      AuditLog audit,
      DbScope scope,
      RecordAccess records) {
    this.mapper = mapper;
    this.permissions = permissions;
    this.audit = audit;
    this.scope = scope;
    this.records = records;
  }

  @Transactional
  public Created create(CurrentAccount current, ProjectCreate request) {
    return AuditLog.attempt(audit, current, "P-PROJECT", null, () -> createWork(current, request));
  }

  private Created createWork(CurrentAccount current, ProjectCreate request) {
    scope.organization(current.organizationId());
    permissions.require(current, "P-PROJECT", null);
    boolean workAccount = current.kind().equals("작업");
    if (!workAccount && !current.kind().equals("소유자")) {
      throw new MlaaException(ErrorCode.ACTION_NOT_PERMITTED, "이 계정으로는 프로젝트를 만들지 않습니다");
    }
    String type = request.type();
    if (type != null && !TYPES.contains(type)) {
      throw new MlaaException(ErrorCode.SCHEMA_VIOLATION, "프로젝트 유형이 아닙니다");
    }
    String name = request.name().strip();
    if (mapper.nameTaken(name)) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "같은 이름의 프로젝트가 있습니다");
    }
    String creatorRole = mapper.creatorRole();
    if (creatorRole == null) {
      throw new MlaaException(ErrorCode.TEMPORARILY_UNAVAILABLE, "제품 기본 역할이 준비되지 않았습니다");
    }
    UUID projectId = Ids.next();
    mapper.insert(projectId, current.organizationId(), name, current.accountId(), type);
    // 만든 사람의 관리 역할은 업무 계정에만 — 소유자 계정이 만들면 프로젝트 역할은 소유자가 따로 준다
    if (workAccount) {
      String[] role = creatorRole.split(":", -1);
      mapper.grantCreator(
          Ids.next(),
          current.organizationId(),
          current.accountId(),
          UUID.fromString(role[0]),
          Integer.parseInt(role[1]),
          projectId);
    }
    // 기록 종류 규칙 — 지금 서버가 다루는 종류만 넣는다(종류가 늘면 여기와 종류 정의를 함께 늘린다)
    mapper.insertKindRule(projectId, current.organizationId(), "요구", "REQ-", "P-REQ");
    mapper.insertCounter(projectId, current.organizationId(), "요구");
    // 기능 영역(요구사항 문서) — 요구가 가리키는 묶음. 번호 머리 글자는 임시 값이다(설계가 정하면 바꾼다)
    mapper.insertKindRule(projectId, current.organizationId(), "요구사항 문서", "RG-", "P-REQ");
    mapper.insertCounter(projectId, current.organizationId(), "요구사항 문서");
    // 공통 기능 영역 — 같은 처리에서 만들고 고정한다. 하나라도 실패하면 프로젝트도 남지 않는다
    UUID commonArea = records.createCommonArea(current, projectId);
    if (mapper.setCommonArea(projectId, commonArea) != 1) {
      throw new IllegalStateException("공통 기능 영역을 고정하지 못했다");
    }
    audit.allowed(current, "P-PROJECT", projectId);
    return new Created(projectId, 1, commonArea);
  }

  @Transactional(readOnly = true)
  public ProjectPage list(
      CurrentAccount current,
      @Nullable String search,
      @Nullable List<String> filter,
      @Nullable String sort,
      @Nullable String group,
      int page,
      int size) {
    scope.organization(current.organizationId());
    // 조직 범위의 목록 보기 행위는 묻지 않는다 — 프로젝트 역할은 목록 보기를 그 프로젝트 범위로 받고(권한 표), 목록에는 볼 수 있는 프로젝트만 담긴다
    ListConditions conditions =
        ListConditions.of(search, filter, sort, group, page, size, PROJECT_SORT);
    List<ProjectItem> items =
        mapper.visiblePage(current.accountId(), conditions).stream()
            .map(row -> new ProjectItem(row.id(), row.name(), row.type(), row.commonAreaId()))
            .toList();
    return new ProjectPage(
        items,
        mapper.countVisible(current.accountId(), conditions),
        conditions.page(),
        conditions.size());
  }

  @Transactional(readOnly = true)
  public MemberPage members(CurrentAccount current, UUID projectId) {
    return AuditLog.attempt(
        audit, current, "P-VIEW-CONTENT", projectId, () -> membersWork(current, projectId));
  }

  private MemberPage membersWork(CurrentAccount current, UUID projectId) {
    scope.organization(current.organizationId());
    if (!permissions.allowed(current, "P-VIEW-CONTENT", projectId)) {
      throw new MlaaException(ErrorCode.NOT_VISIBLE);
    }
    List<MemberItem> items =
        mapper.members(projectId).stream()
            .map(row ->
                new MemberItem(
                    row.id(),
                    row.kind(),
                    row.memberName(),
                    row.memberId(),
                    row.roleId(),
                    row.projectId()))
            .toList();
    return new MemberPage(items, items.size(), 1, Math.max(items.size(), 1));
  }
}
