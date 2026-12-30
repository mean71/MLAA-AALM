package dev.mlaa.foundation.project.service;

import dev.mlaa.foundation.audit.api.AuditActor;
import dev.mlaa.foundation.audit.api.AuditEntry;
import dev.mlaa.foundation.audit.api.AuditLog;
import dev.mlaa.foundation.project.api.ProjectMembers;
import dev.mlaa.foundation.project.domain.ProjectRow;
import dev.mlaa.foundation.project.dto.ProjectDtos.Created;
import dev.mlaa.foundation.project.dto.ProjectDtos.MemberItem;
import dev.mlaa.foundation.project.dto.ProjectDtos.MemberPage;
import dev.mlaa.foundation.project.dto.ProjectDtos.ProjectCreate;
import dev.mlaa.foundation.project.dto.ProjectDtos.ProjectItem;
import dev.mlaa.foundation.project.dto.ProjectDtos.ProjectPage;
import dev.mlaa.foundation.project.dto.ProjectDtos.ProjectUpdate;
import dev.mlaa.foundation.project.dto.ProjectDtos.Updated;
import dev.mlaa.foundation.project.mapper.ProjectMapper;
import dev.mlaa.foundation.records.api.RecordAccess;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.DbScope;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.Ids;
import dev.mlaa.global.common.ListConditions;
import dev.mlaa.global.common.MlaaException;
import dev.mlaa.global.port.AuthorizationPort;
import dev.mlaa.global.port.RequestLedgerPort;
import jakarta.annotation.PostConstruct;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 프로젝트 — 만들기 · 목록 · 한 프로젝트 · 설정 바꾸기(보관 · 보관 풀기 · 이름 · 유형).
 *
 * <p>새 프로젝트는 만든 사람, 따로 역할을 받은 사람, 조직 범위의 보기 권한이 있는 계정(소유자 계정 · 조직 관리자)이 본다. 프로젝트 만들기 권한이 있는 계정이
 * 만든다. 만든 업무 계정은 그 프로젝트의 관리 역할을 저절로 받는다 — 소유자 계정은 조직의 루트라 이미 모든 권한이 있어 따로 붙이지 않는다. 만들 때 기록 종류 규칙과
 * 번호 발급 줄을 함께 넣는다.
 */
@Service
public class ProjectService implements ProjectMembers {

  /** 프로젝트 목록에서 정렬할 수 있는 열 */
  private static final Set<String> PROJECT_SORT = Set.of("name", "type");

  private static final Set<String> TYPES = Set.of("공공", "제품 회사");

  /** 프로젝트 만들기 — 조직 범위의 행위. 설정 · 보관(P-PROJECT)과 다른 행위라 만들기만 가진 계정은 남의 프로젝트를 고치지 못한다 */
  private static final String CREATE = "P-PROJECT-CREATE";

  /** 공통 기능 영역 — 프로젝트 표의 common_area_id가 고정하는 씨앗의 연결 이름 */
  private static final String COMMON_AREA = "common_area";

  private final ProjectMapper mapper;
  private final AuthorizationPort permissions;
  private final AuditLog audit;
  private final DbScope scope;
  private final RecordAccess records;
  private final RequestLedgerPort ledger;

  ProjectService(
      ProjectMapper mapper,
      AuthorizationPort permissions,
      AuditLog audit,
      DbScope scope,
      RecordAccess records,
      RequestLedgerPort ledger) {
    this.mapper = mapper;
    this.permissions = permissions;
    this.audit = audit;
    this.scope = scope;
    this.records = records;
    this.ledger = ledger;
  }

  /** 종류 정의에 공통 기능 영역 씨앗이 없으면 서버가 뜨지 않는다(프로젝트 만들기마다 실패하는 대신) */
  @PostConstruct
  void requireCommonAreaSeed() {
    if (!records.seedLinks().contains(COMMON_AREA)) {
      throw new IllegalStateException("종류 정의에 공통 기능 영역 씨앗(" + COMMON_AREA + ")이 없다");
    }
  }

  @Transactional
  public Created create(CurrentAccount current, ProjectCreate request) {
    return AuditLog.attempt(audit, current, CREATE, null, () -> createWork(current, request));
  }

  private Created createWork(CurrentAccount current, ProjectCreate request) {
    scope.organization(current.organizationId());
    permissions.require(current, CREATE, null);
    // 소유자 계정은 조직의 루트라 모든 프로젝트에 권한이 있다 — 만든 사람의 관리 역할은 업무 계정에만 붙인다
    boolean workAccount = current.kind().equals("작업");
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
    // 만든 사람의 관리 역할은 업무 계정에만(소유자 계정은 이미 조직 범위로 모든 권한이 있다)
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
    // 기록 종류 규칙과 번호 발급 줄, 종류 정의의 프로젝트 씨앗 기록 — 종류 정의대로(종류가 늘면 종류 정의 파일만 더한다)
    Map<String, UUID> seeded = records.prepareProject(current, projectId);
    // 공통 기능 영역 — 같은 처리에서 만든 씨앗을 고정한다. 하나라도 실패하면 프로젝트도 남지 않는다
    UUID commonArea = seeded.get(COMMON_AREA);
    if (commonArea == null || mapper.setCommonArea(projectId, commonArea) != 1) {
      throw new IllegalStateException("공통 기능 영역을 고정하지 못했다");
    }
    audit.allowed(current, CREATE, projectId);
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
            .map(ProjectService::item)
            .toList();
    return new ProjectPage(
        items,
        mapper.countVisible(current.accountId(), conditions),
        conditions.page(),
        conditions.size());
  }

  private static ProjectItem item(ProjectRow row) {
    return new ProjectItem(
        row.id(), row.name(), row.type(), row.commonAreaId(), row.archived(), row.version());
  }

  /** 한 프로젝트 — 내용을 볼 수 있는 사람(볼 수 없거나 없으면 없는 것으로) */
  @Transactional(readOnly = true)
  public ProjectItem get(CurrentAccount current, UUID projectId) {
    return AuditLog.attempt(
        audit,
        current,
        "P-VIEW-CONTENT",
        projectId,
        () -> {
          scope.organization(current.organizationId());
          ProjectRow row = mapper.one(projectId);
          if (row == null || !permissions.allowed(current, "P-VIEW-CONTENT", projectId)) {
            throw new MlaaException(ErrorCode.NOT_VISIBLE);
          }
          return item(row);
        });
  }

  /**
   * 설정 바꾸기 — 보낸 칸만 바꾸고 프로젝트 버전을 올린다. 보관한 프로젝트는 보관을 푼 뒤에 이름 · 유형을 바꾼다. 보관은 진행 중인 쓰기가 끝난 뒤에 된다(줄을 FOR
   * UPDATE로 잡는다).
   */
  @Transactional
  public Updated update(
      CurrentAccount current,
      UUID projectId,
      ProjectUpdate request,
      RequestLedgerPort.@Nullable Key requestKey) {
    return AuditLog.attempt(
        audit,
        current,
        "P-PROJECT",
        projectId,
        () -> updateWork(current, projectId, request, requestKey));
  }

  private Updated updateWork(
      CurrentAccount current,
      UUID projectId,
      ProjectUpdate request,
      RequestLedgerPort.@Nullable Key requestKey) {
    scope.organization(current.organizationId());
    Updated earlier = ledger.begin(current, requestKey, Updated.class);
    if (mapper.one(projectId) == null
        || !permissions.allowed(current, "P-VIEW-CONTENT", projectId)) {
      throw new MlaaException(ErrorCode.NOT_VISIBLE);
    }
    permissions.require(current, "P-PROJECT", projectId);
    if (earlier != null) {
      return earlier;
    }
    Integer seen = request.version();
    if (seen == null) {
      throw MlaaException.field(ErrorCode.SCHEMA_VIOLATION, "/ver", "내가 본 버전이 필요합니다");
    }
    if (request.archived() == null && request.name() == null && request.type() == null) {
      throw new MlaaException(ErrorCode.SCHEMA_VIOLATION, "바꿀 것이 없습니다");
    }
    ProjectRow row = mapper.lockForSettings(projectId);
    if (row == null) {
      throw new MlaaException(ErrorCode.NOT_VISIBLE);
    }
    if (row.version() != seen) {
      throw new MlaaException(ErrorCode.VERSION_CONFLICT);
    }
    boolean archived = request.archived() == null ? row.archived() : request.archived();
    if (request.archived() != null && request.archived() == row.archived()) {
      throw MlaaException.field(
          ErrorCode.VALUE_CHECK_FAILED,
          "/archived",
          row.archived() ? "이미 보관한 프로젝트입니다" : "보관한 프로젝트가 아닙니다");
    }
    if ((request.name() != null || request.type() != null) && archived) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "보관한 프로젝트는 보관을 푼 뒤에 이름 · 유형을 바꿉니다");
    }
    String name = row.name();
    if (request.name() != null) {
      name = request.name().strip();
      if (name.isEmpty()) {
        throw MlaaException.field(ErrorCode.SCHEMA_VIOLATION, "/name", "이름이 필요합니다");
      }
      if (mapper.nameTakenByOther(name, projectId)) {
        throw MlaaException.field(ErrorCode.VALUE_CHECK_FAILED, "/name", "같은 이름의 프로젝트가 있습니다");
      }
    }
    String type = row.type();
    if (request.type() != null) {
      if (!TYPES.contains(request.type())) {
        throw MlaaException.field(ErrorCode.SCHEMA_VIOLATION, "/type", "프로젝트 유형이 아닙니다");
      }
      type = request.type();
    }
    if (mapper.updateSettings(projectId, name, type, archived, row.version()) != 1) {
      throw new MlaaException(ErrorCode.VERSION_CONFLICT);
    }
    Updated updated = new Updated(projectId, row.version() + 1);
    audit.allowed(
        AuditActor.of(current),
        AuditEntry.of("P-PROJECT", projectId).versions(row.version(), updated.version()));
    ledger.complete(current, requestKey, updated);
    return updated;
  }

  @Transactional(readOnly = true)
  public MemberPage members(CurrentAccount current, UUID projectId) {
    return AuditLog.attempt(
        audit, current, "P-VIEW-CONTENT", projectId, () -> membersWork(current, projectId));
  }

  @Override
  @Transactional(readOnly = true)
  public List<Assigned> assigned(CurrentAccount current, UUID projectId) {
    return members(current, projectId).items().stream()
        .map(item -> new Assigned(item.memberId(), item.memberName(), item.roleId()))
        .toList();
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
