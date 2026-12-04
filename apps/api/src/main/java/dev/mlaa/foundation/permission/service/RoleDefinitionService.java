package dev.mlaa.foundation.permission.service;

import dev.mlaa.foundation.audit.api.AuditActor;
import dev.mlaa.foundation.audit.api.AuditEntry;
import dev.mlaa.foundation.audit.api.AuditLog;
import dev.mlaa.foundation.audit.api.DenyReason;
import dev.mlaa.foundation.permission.domain.RoleActionRow;
import dev.mlaa.foundation.permission.domain.RoleDefinitionRows.ActionRow;
import dev.mlaa.foundation.permission.domain.RoleDefinitionRows.DependentGrant;
import dev.mlaa.foundation.permission.domain.RoleDefinitionRows.HeldGrant;
import dev.mlaa.foundation.permission.domain.RoleDefinitionRows.RoleHead;
import dev.mlaa.foundation.permission.dto.RoleDefinitionDtos.ActionItem;
import dev.mlaa.foundation.permission.dto.RoleDefinitionDtos.ActionPage;
import dev.mlaa.foundation.permission.dto.RoleDefinitionDtos.OverflowItem;
import dev.mlaa.foundation.permission.dto.RoleDefinitionDtos.Preview;
import dev.mlaa.foundation.permission.dto.RoleDefinitionDtos.PreviewItem;
import dev.mlaa.foundation.permission.dto.RoleDefinitionDtos.PreviewRequest;
import dev.mlaa.foundation.permission.dto.RoleDefinitionDtos.PreviewSummary;
import dev.mlaa.foundation.permission.dto.RoleDefinitionDtos.RoleCreate;
import dev.mlaa.foundation.permission.dto.RoleDefinitionDtos.RoleUpdate;
import dev.mlaa.foundation.permission.dto.RoleGrantDtos.Changed;
import dev.mlaa.foundation.permission.mapper.RoleDefinitionMapper;
import dev.mlaa.foundation.permission.mapper.RoleGrantMapper;
import dev.mlaa.global.common.CodeHasher;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.DbScope;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.Ids;
import dev.mlaa.global.common.MlaaException;
import dev.mlaa.global.port.AuthorizationPort;
import dev.mlaa.global.port.ConfirmationPort;
import dev.mlaa.global.port.RequestLedgerPort;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.json.JsonMapper;

/**
 * 권한 역할의 정의 — 행위 사전, 역할 만들기 · 새 버전 · 보관 · 되살리기와 저장 전 영향 미리 보기.
 *
 * <p>역할은 세부 권한마다 「할 수 있음」과 「남에게 줄 수 있음」을 따로 담는다. 범위 종류(조직 · 프로젝트)와 역할 종류(일반 · 승인 전용)는 만들 때 정하고 바꾸지
 * 못한다. 고치면 새 버전이 되고 그 역할의 할당은 다음 판정부터 새 버전으로 계산된다. 만들기 · 고치기는 사람 승인(같은 패스키 다시 확인)을 받아 하고, 받은 사람이 있는
 * 역할을 고칠 때는 저장 전에 본 영향과 저장 때 다시 계산한 영향이 같아야 한다.
 *
 * <p>담는 울타리: 만드는 사람이 남에게 줄 수 있는 세부 권한만 담는다 — 역할 주기가 든 조직 범위 할당 하나의 「남에게 줄 수 있음」이 승인 행위 밖 전부를 덮어야
 * 하고, 승인 행위는 승인 역할 주기 권한이 있어야 한다. 소유자 계정은 막힘 없음. 자기가 받은 역할을 넓혀도 거부하지 않고 버전과 감사에 표지를 남긴다.
 */
@Service
public class RoleDefinitionService {

  /** 행위 분류 — 서비스 관리 행위 */
  private static final String SERVICE_CLASS = "서비스";

  static final String ROLE_WRITE = "P-ROLE-WRITE";
  static final String APPROVER_GRANT = "P-APPROVER-GRANT";
  static final String TARGET_KIND = "권한 역할";
  private static final String VIEW_META = "P-VIEW-META";
  private static final String VIEW_CONTENT = "P-VIEW-CONTENT";

  /** 조직 관리 묶음 — 따름이 「목록 · 활동 기록 보기」인 묶음. 나머지 쓰기는 「내용 보기」 */
  private static final Set<String> ORG_GROUPS = Set.of("계정과 구성원", "권한", "조직 설정");

  /** 넓히면 미리 보기가 따로 알리는 행위 — 승인 행위와 역할 주기 */
  private static final Set<String> GRANTING = Set.of("P-GRANT", APPROVER_GRANT);

  private static final int OVERFLOW_SHOWN = 50;
  private static final JsonMapper JSON = JsonMapper.builder().build();

  private final RoleDefinitionMapper mapper;
  private final RoleGrantMapper roles;
  private final AuthorizationPort permissions;
  private final AuditLog audit;
  private final DbScope scope;
  private final ConfirmationPort confirmations;
  private final RequestLedgerPort ledger;

  RoleDefinitionService(
      RoleDefinitionMapper mapper,
      RoleGrantMapper roles,
      AuthorizationPort permissions,
      AuditLog audit,
      DbScope scope,
      ConfirmationPort confirmations,
      RequestLedgerPort ledger) {
    this.mapper = mapper;
    this.roles = roles;
    this.permissions = permissions;
    this.audit = audit;
    this.scope = scope;
    this.confirmations = confirmations;
    this.ledger = ledger;
  }

  // ---------------------------------------------------------------- 행위 사전

  @Transactional(readOnly = true)
  public ActionPage actions(CurrentAccount current, @Nullable Boolean assignableOnly) {
    scope.organization(current.organizationId());
    List<ActionItem> items =
        catalog().values().stream()
            .filter(a -> !Boolean.TRUE.equals(assignableOnly) || a.assignable())
            .toList();
    return new ActionPage(items, items.size());
  }

  /** 행위 사전 — 행위 ID → 항목, 차례대로 */
  private Map<String, ActionItem> catalog() {
    Map<String, ActionItem> out = new LinkedHashMap<>();
    for (ActionRow row : mapper.actions()) {
      boolean assignable = row.group() != null;
      List<String> kinds =
          row.scopeKinds() == null ? List.of() : Arrays.asList(row.scopeKinds().split(","));
      out.put(
          row.id(),
          new ActionItem(
              row.id(),
              row.name(),
              row.summary(),
              row.group(),
              row.order(),
              row.actionClass(),
              row.condition(),
              kinds,
              assignable ? requires(row) : List.of(),
              assignable,
              row.agentOk(),
              row.directOk()));
    }
    return out;
  }

  /** 따름 — 보기 · 승인 행위는 없음, 조직 관리 묶음은 목록 · 활동 기록 보기, 나머지는 내용 보기 */
  private static List<String> requires(ActionRow row) {
    if (row.id().equals(VIEW_META)
        || row.id().equals(VIEW_CONTENT)
        || row.actionClass().equals("승인")) {
      return List.of();
    }
    return List.of(ORG_GROUPS.contains(row.group()) ? VIEW_META : VIEW_CONTENT);
  }

  // ---------------------------------------------------------------- 만들기

  @Transactional
  public Changed create(CurrentAccount current, RoleCreate request, RequestLedgerPort.Key key) {
    return AuditLog.attempt(
        audit,
        current,
        ROLE_WRITE,
        null,
        () -> {
          scope.organization(current.organizationId());
          Changed earlier = ledger.begin(current, key, Changed.class);
          if (earlier != null) {
            permissions.require(current, ROLE_WRITE, null);
            return earlier;
          }
          Changed result = createWork(current, request, key.value());
          ledger.complete(current, key, result);
          return result;
        });
  }

  private Changed createWork(CurrentAccount current, RoleCreate request, String requestKey) {
    permissions.require(current, ROLE_WRITE, null);
    if (request.legacy()) {
      throw new MlaaException(ErrorCode.SCHEMA_VIOLATION, "옛 칸 대신 세부 권한 배열을 보내 주세요");
    }
    String name = required(request.name(), "/name");
    String roleClass = oneOf(request.roleClass(), "/role_class", "일반", "승인 전용");
    String scopeKind = oneOf(request.scopeKind(), "/scope_kind", "조직", "프로젝트");
    Content content =
        validate(
            current,
            roleClass,
            scopeKind,
            request.allowedActions(),
            request.grantableActions(),
            true);
    requireName(name, null);
    Map<String, Object> inputs = inputs(null, null, name, roleClass, scopeKind, content, null);
    confirmations.consume(
        current,
        request.approvalId(),
        new ConfirmationPort.Binding(ROLE_WRITE, TARGET_KIND, null, 1, null, inputs),
        requestKey);
    UUID id = Ids.next();
    mapper.insertRole(id, current.organizationId(), roleClass);
    writeVersion(current, id, 1, name, roleClass, scopeKind, content, request.approvalId(), "없음");
    roles.bumpAuthzVersion(current.organizationId());
    audit.allowed(
        AuditActor.of(current),
        AuditEntry.of(ROLE_WRITE, id).versions(null, 1).judged("역할=만들기", null));
    return new Changed(id, 1);
  }

  // ---------------------------------------------------------------- 고치기

  @Transactional
  public Changed update(
      CurrentAccount current, UUID roleId, RoleUpdate request, RequestLedgerPort.Key key) {
    return AuditLog.attempt(
        audit,
        current,
        ROLE_WRITE,
        roleId,
        () -> {
          scope.organization(current.organizationId());
          Changed earlier = ledger.begin(current, key, Changed.class);
          if (earlier != null) {
            permissions.require(current, ROLE_WRITE, null, roleId);
            return earlier;
          }
          Changed result = updateWork(current, roleId, request, key.value());
          ledger.complete(current, key, result);
          return result;
        });
  }

  private Changed updateWork(
      CurrentAccount current, UUID roleId, RoleUpdate request, String requestKey) {
    permissions.require(current, ROLE_WRITE, null, roleId);
    if (request.legacy()) {
      throw new MlaaException(ErrorCode.SCHEMA_VIOLATION, "옛 칸 대신 세부 권한 배열을 보내 주세요");
    }
    RoleHead head = editable(current, roleId);
    if (request.roleClass() != null && !request.roleClass().equals(head.roleClass())) {
      throw MlaaException.field(
          ErrorCode.VALUE_CHECK_FAILED, "/role_class", "역할 종류는 만든 뒤 바꿀 수 없습니다");
    }
    String scopeKind = Objects.requireNonNull(head.scope(), "조직 역할의 범위");
    if (request.scopeKind() != null && !request.scopeKind().equals(scopeKind)) {
      throw MlaaException.field(
          ErrorCode.VALUE_CHECK_FAILED, "/scope_kind", "범위 종류는 만든 뒤 바꿀 수 없습니다");
    }
    if (head.version() != request.baseVersion()) {
      throw MlaaException.field(
          ErrorCode.VERSION_CONFLICT, "/base_version", "그 사이 역할이 바뀌었습니다 — 다시 읽어 주세요");
    }
    String name = request.name() == null ? head.name() : required(request.name(), "/name");
    Content content =
        validate(
            current,
            head.roleClass(),
            scopeKind,
            request.allowedActions(),
            request.grantableActions(),
            true);
    if (!name.equals(head.name())) {
      requireName(name, roleId);
    }
    Impact impact = impact(head, content);
    requireRemovalsWithinCeiling(current, head, scopeKind, impact);
    if (!impact.overflow().isEmpty()) {
      throw MlaaException.field(
          ErrorCode.VALUE_CHECK_FAILED,
          "/grantable_actions",
          "이 역할로 이미 준 할당 " + impact.overflow().size() + "개를 더는 덮지 못합니다 — 영향 미리 보기를 확인해 주세요");
    }
    String fingerprint = impact.held().isEmpty() ? null : impact.fingerprint();
    if (fingerprint != null && !fingerprint.equals(request.impactFingerprint())) {
      audit.denied(current, ROLE_WRITE, roleId, DenyReason.VERSION_MISMATCH);
      throw MlaaException.field(
              ErrorCode.VERSION_CONFLICT, "/impact_fingerprint", "영향 범위가 바뀌었습니다 — 다시 보고 저장해 주세요")
          .audited();
    }
    Map<String, Object> inputs =
        inputs(roleId, head.version(), name, head.roleClass(), scopeKind, content, fingerprint);
    confirmations.consume(
        current,
        request.approvalId(),
        new ConfirmationPort.Binding(ROLE_WRITE, TARGET_KIND, roleId, 1, null, inputs),
        requestKey);
    int next = head.version() + 1;
    String selfWiden = impact.widens() ? mapper.holder(roleId, current.accountId()) : "없음";
    writeVersion(
        current,
        roleId,
        next,
        name,
        head.roleClass(),
        scopeKind,
        content,
        request.approvalId(),
        selfWiden);
    if (mapper.setVersion(roleId, head.version(), next) != 1) {
      throw new MlaaException(ErrorCode.VERSION_CONFLICT);
    }
    roles.bumpAuthzVersion(current.organizationId());
    audit.allowed(
        AuditActor.of(current),
        AuditEntry.of(ROLE_WRITE, roleId)
            .versions(head.version(), next)
            .judged(selfWiden.equals("없음") ? "역할=새 버전" : "역할=새 버전;자기 권한 넓힘=" + selfWiden, null));
    return new Changed(roleId, next);
  }

  // ---------------------------------------------------------------- 보관 · 되살리기

  @Transactional
  public Changed archive(
      CurrentAccount current, UUID roleId, int baseVersion, RequestLedgerPort.Key key) {
    return archiveOrRestore(current, roleId, baseVersion, key, true);
  }

  @Transactional
  public Changed restore(
      CurrentAccount current, UUID roleId, int baseVersion, RequestLedgerPort.Key key) {
    return archiveOrRestore(current, roleId, baseVersion, key, false);
  }

  private Changed archiveOrRestore(
      CurrentAccount current,
      UUID roleId,
      int baseVersion,
      RequestLedgerPort.Key key,
      boolean archive) {
    return AuditLog.attempt(
        audit,
        current,
        ROLE_WRITE,
        roleId,
        () -> {
          scope.organization(current.organizationId());
          Changed earlier = ledger.begin(current, key, Changed.class);
          if (earlier != null) {
            permissions.require(current, ROLE_WRITE, null, roleId);
            return earlier;
          }
          permissions.require(current, ROLE_WRITE, null, roleId);
          RoleHead head = organizationRole(roleId);
          if (head.version() != baseVersion) {
            throw MlaaException.field(
                ErrorCode.VERSION_CONFLICT, "/base_version", "그 사이 역할이 바뀌었습니다 — 다시 읽어 주세요");
          }
          if (archive) {
            if (head.archivedAt() != null) {
              throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "이미 보관한 역할입니다");
            }
            int held = mapper.heldGrants(roleId).size();
            if (held > 0) {
              throw new MlaaException(
                  ErrorCode.VALUE_CHECK_FAILED,
                  "이 역할을 받은 할당 " + held + "개가 있어 보관할 수 없습니다 — 먼저 회수해 주세요");
            }
            mapper.archive(roleId);
          } else {
            if (head.archivedAt() == null) {
              throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "보관한 역할이 아닙니다");
            }
            if (mapper.nameTaken(head.name(), roleId)) {
              throw MlaaException.field(
                  ErrorCode.VALUE_CHECK_FAILED, "/name", "같은 이름의 역할이 있습니다 — 이름을 바꾼 뒤 되살리세요");
            }
            mapper.restore(roleId);
          }
          roles.bumpAuthzVersion(current.organizationId());
          audit.allowed(
              AuditActor.of(current),
              AuditEntry.of(ROLE_WRITE, roleId).judged(archive ? "역할=보관" : "역할=되살리기", null));
          Changed result = new Changed(roleId, head.version());
          ledger.complete(current, key, result);
          return result;
        });
  }

  // ---------------------------------------------------------------- 영향 미리 보기

  @Transactional
  public Preview preview(CurrentAccount current, PreviewRequest request) {
    return AuditLog.attempt(
        audit,
        current,
        ROLE_WRITE,
        request.roleId(),
        () -> {
          scope.organization(current.organizationId());
          permissions.require(current, ROLE_WRITE, null, request.roleId());
          RoleHead head;
          String roleClass;
          String scopeKind;
          if (request.roleId() == null) {
            head = null;
            roleClass = oneOf(request.roleClass(), "/role_class", "일반", "승인 전용");
            scopeKind = oneOf(request.scopeKind(), "/scope_kind", "조직", "프로젝트");
          } else {
            head = editable(current, request.roleId());
            roleClass = head.roleClass();
            scopeKind = Objects.requireNonNull(head.scope(), "조직 역할의 범위");
            if (request.baseVersion() != null && head.version() != request.baseVersion()) {
              throw MlaaException.field(
                  ErrorCode.VERSION_CONFLICT, "/base_version", "그 사이 역할이 바뀌었습니다 — 다시 읽어 주세요");
            }
          }
          Content content =
              validate(
                  current,
                  roleClass,
                  scopeKind,
                  request.allowedActions(),
                  request.grantableActions(),
                  true);
          Impact impact = head == null ? Impact.none(content) : impact(head, content);
          int size = Math.min(Math.max(Objects.requireNonNullElse(request.size(), 50), 1), 100);
          int page = Math.max(Objects.requireNonNullElse(request.page(), 1), 1);
          List<PreviewItem> changed = impact.items();
          List<PreviewItem> shown =
              changed.stream().skip((long) (page - 1) * size).limit(size).toList();
          Map<String, ActionItem> catalog = catalog();
          boolean orgWide = scopeKind.equals("조직") && content.allowed().contains(VIEW_CONTENT);
          List<String> sensitive =
              impact.addedActions().stream()
                  .filter(a -> GRANTING.contains(a) || isApproval(catalog, a))
                  .toList();
          String selfWiden =
              head != null && impact.widens()
                  ? mapper.holder(head.id(), current.accountId())
                  : "없음";
          int current0 = head == null ? 0 : head.version();
          return new Preview(
              head == null ? null : head.id(),
              current0,
              current0 + 1,
              new PreviewSummary(
                  impact.held().size(),
                  (int) impact.held().stream().map(HeldGrant::subjectId).distinct().count(),
                  (int)
                      changed.stream()
                          .filter(i -> !i.gained().isEmpty())
                          .map(PreviewItem::accountId)
                          .distinct()
                          .count(),
                  (int)
                      changed.stream()
                          .filter(i -> !i.lost().isEmpty())
                          .map(PreviewItem::accountId)
                          .distinct()
                          .count(),
                  impact.overflow().size()),
              impact.addedActions(),
              impact.removedActions(),
              impact.addedGrantable(),
              impact.removedGrantable(),
              orgWide,
              sensitive,
              selfWiden,
              shown,
              impact.overflow().stream().limit(OVERFLOW_SHOWN).toList(),
              changed.size(),
              page,
              size,
              impact.fingerprint());
        });
  }

  // ---------------------------------------------------------------- 검사

  /** 저장할 세부 권한(정렬 · 겹침 없음) */
  private record Content(List<String> allowed, List<String> grantable) {}

  private Content validate(
      CurrentAccount current,
      String roleClass,
      String scopeKind,
      @Nullable List<String> allowedIn,
      @Nullable List<String> grantableIn,
      boolean allowedSent) {
    if (!allowedSent || allowedIn == null) {
      throw MlaaException.field(ErrorCode.SCHEMA_VIOLATION, "/allowed_actions", "할 수 있음을 보내 주세요");
    }
    if (grantableIn == null) {
      throw MlaaException.field(
          ErrorCode.SCHEMA_VIOLATION, "/grantable_actions", "남에게 줄 수 있음을 보내 주세요");
    }
    Map<String, ActionItem> catalog = catalog();
    List<String> allowed = distinctSorted(allowedIn, "/allowed_actions");
    List<String> grantable = distinctSorted(grantableIn, "/grantable_actions");
    if (allowed.isEmpty()) {
      throw MlaaException.field(
          ErrorCode.VALUE_CHECK_FAILED, "/allowed_actions", "할 수 있음을 하나 이상 켜 주세요");
    }
    checkEach(catalog, allowed, "/allowed_actions", scopeKind);
    // 남에게 줄 수 있음: 조직 역할은 프로젝트 행위도 준다(조직 관리자가 편집자 역할을 주듯), 프로젝트 역할은 그 프로젝트 안의 행위만
    checkEach(catalog, grantable, "/grantable_actions", scopeKind.equals("조직") ? null : scopeKind);
    boolean approverRole = roleClass.equals("승인 전용");
    for (int i = 0; i < allowed.size(); i++) {
      if (!approverRole && isApproval(catalog, allowed.get(i))) {
        throw MlaaException.field(
            ErrorCode.VALUE_CHECK_FAILED, "/allowed_actions/" + i, "승인 행위는 승인 전용 역할에만 넣을 수 있습니다");
      }
    }
    if (approverRole && allowed.stream().noneMatch(a -> isApproval(catalog, a))) {
      throw MlaaException.field(
          ErrorCode.VALUE_CHECK_FAILED, "/allowed_actions", "승인 전용 역할에는 승인 행위가 하나 이상 있어야 합니다");
    }
    for (int i = 0; i < grantable.size(); i++) {
      if (isApproval(catalog, grantable.get(i))) {
        throw MlaaException.field(
            ErrorCode.VALUE_CHECK_FAILED, "/grantable_actions/" + i, "승인 행위는 승인 역할을 주는 것으로만 넘어갑니다");
      }
    }
    follows(catalog, allowed, "/allowed_actions");
    follows(catalog, grantable, "/grantable_actions");
    fence(current, catalog, approverRole, allowed, grantable);
    return new Content(allowed, grantable);
  }

  private static List<String> distinctSorted(List<String> in, String field) {
    Set<String> set = new TreeSet<>();
    for (String a : in) {
      if (a == null || !set.add(a)) {
        throw MlaaException.field(ErrorCode.SCHEMA_VIOLATION, field, "같은 세부 권한이 두 번 있습니다");
      }
    }
    return List.copyOf(set);
  }

  private static void checkEach(
      Map<String, ActionItem> catalog,
      List<String> actions,
      String field,
      @Nullable String scopeKind) {
    for (int i = 0; i < actions.size(); i++) {
      ActionItem item = catalog.get(actions.get(i));
      // 서비스 관리 행위는 범위가 서비스인 할당으로만 판정한다 — 조직 · 프로젝트 역할에는 할 수 있음 · 남에게 줄 수 있음 모두 담지 못한다(소유자 계정도)
      if (item != null && item.actionClass().equals(SERVICE_CLASS)) {
        throw MlaaException.field(
            ErrorCode.VALUE_CHECK_FAILED, field + "/" + i, "서비스 관리 행위는 조직 · 프로젝트 역할에 담지 않습니다");
      }
      if (item == null || !item.assignable()) {
        throw MlaaException.field(
            ErrorCode.VALUE_CHECK_FAILED, field + "/" + i, "역할에 담을 수 없는 행위입니다");
      }
      if (scopeKind != null && !item.scopeKinds().contains(scopeKind)) {
        throw MlaaException.field(
            ErrorCode.VALUE_CHECK_FAILED, field + "/" + i, "이 행위는 " + scopeKind + " 역할에 담지 않습니다");
      }
    }
  }

  private static boolean isApproval(Map<String, ActionItem> catalog, String actionId) {
    ActionItem item = catalog.get(actionId);
    return item != null && item.actionClass().equals("승인");
  }

  /** 따름 — 켠 행위가 요구하는 행위도 켜져 있어야 한다 */
  private static void follows(Map<String, ActionItem> catalog, List<String> actions, String field) {
    for (int i = 0; i < actions.size(); i++) {
      for (String needed : Objects.requireNonNull(catalog.get(actions.get(i))).requires()) {
        if (!actions.contains(needed)) {
          throw MlaaException.field(
              ErrorCode.VALUE_CHECK_FAILED,
              field + "/" + i,
              Objects.requireNonNull(catalog.get(needed)).name() + "도 함께 켜야 합니다");
        }
      }
    }
  }

  /** 담는 울타리 — 소유자 계정은 막힘 없음 */
  private void fence(
      CurrentAccount current,
      Map<String, ActionItem> catalog,
      boolean approverRole,
      List<String> allowed,
      List<String> grantable) {
    if (mapper.owner(current.accountId())) {
      return;
    }
    if (approverRole) {
      permissions.require(current, APPROVER_GRANT, null);
    }
    Set<String> wanted = new LinkedHashSet<>(allowed);
    wanted.addAll(grantable);
    wanted.removeIf(a -> isApproval(catalog, a));
    if (!wanted.isEmpty() && !mapper.fenceCovers(current.accountId(), List.copyOf(wanted))) {
      audit.denied(current, ROLE_WRITE, null, DenyReason.OUT_OF_SCOPE);
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "내가 남에게 줄 수 없는 일은 역할에 담을 수 없습니다")
          .audited();
    }
  }

  /**
   * 빼는 울타리 — 남의 계정이 받은 유효 할당이 있는 역할에서 행위(할 수 있음 · 남에게 줄 수 있음)를 빼는 새 버전은 그 계정들의 권한을 줄인다. 빼는 것마다 내 역할
   * 할당 하나가 그 행위를 남에게 줄 수 있고 그 역할이 쓰이는 범위를 혼자 덮을 때만 한다(역할 회수와 같은 꼴). 소유자 계정은 막힘 없음. 받은 할당이 없거나 모두 자기
   * 계정의 것이면 보지 않는다. 승인 전용 역할은 승인 역할 주기 권한으로 이미 판정했고 승인 행위는 남에게 줄 수 있음에 없어 여기서 세지 않는다.
   */
  private void requireRemovalsWithinCeiling(
      CurrentAccount current, RoleHead head, String scopeKind, Impact impact) {
    if (head.roleClass().equals("승인 전용")
        || impact.held().stream().allMatch(g -> g.subjectId().equals(current.accountId()))
        || mapper.owner(current.accountId())) {
      return;
    }
    Map<String, ActionItem> catalog = catalog();
    Set<String> removed = new TreeSet<>(impact.removedActions());
    removed.addAll(impact.removedGrantable());
    removed.removeIf(a -> isApproval(catalog, a));
    if (removed.isEmpty()) {
      return;
    }
    List<String> beyond =
        mapper.removalsBeyondCeiling(
            current.accountId(), head.id(), scopeKind, List.copyOf(removed));
    if (!beyond.isEmpty()) {
      audit.denied(current, ROLE_WRITE, head.id(), DenyReason.OUT_OF_SCOPE);
      String names =
          beyond.stream()
              .map(a -> {
                ActionItem item = catalog.get(a);
                return item == null ? a : item.name();
              })
              .collect(java.util.stream.Collectors.joining(" · "));
      throw new MlaaException(
              ErrorCode.ACTION_NOT_PERMITTED, "받은 계정이 있는 역할에서 내가 남에게 줄 수 없는 일은 빼지 못합니다 — " + names)
          .audited();
    }
  }

  private void requireName(String name, @Nullable UUID exceptId) {
    if (mapper.nameTaken(name, exceptId)) {
      throw MlaaException.field(ErrorCode.VALUE_CHECK_FAILED, "/name", "같은 이름의 역할이 있습니다");
    }
  }

  private static String required(@Nullable String value, String field) {
    if (value == null || value.isBlank() || value.strip().length() > 200) {
      throw MlaaException.field(ErrorCode.SCHEMA_VIOLATION, field, "이름을 적어 주세요(200자 안)");
    }
    return value.strip();
  }

  private static String oneOf(@Nullable String value, String field, String... allowed) {
    if (value == null || !Arrays.asList(allowed).contains(value)) {
      throw MlaaException.field(
          ErrorCode.SCHEMA_VIOLATION, field, String.join(" · ", allowed) + " 가운데 하나");
    }
    return value;
  }

  /** 고칠 수 있는 조직 역할 — 잠근 채 */
  private RoleHead editable(CurrentAccount current, UUID roleId) {
    RoleHead head = organizationRole(roleId);
    if (head.archivedAt() != null) {
      throw MlaaException.field(ErrorCode.VALUE_CHECK_FAILED, "/role_id", "보관한 역할입니다 — 되살린 뒤 고치세요");
    }
    if (head.roleClass().equals("승인 전용") && !mapper.owner(current.accountId())) {
      permissions.require(current, APPROVER_GRANT, null, roleId);
    }
    return head;
  }

  /** 이 조직이 만든 역할(제품 기본 · 주인 · 서비스 역할은 고치지 못함) */
  private RoleHead organizationRole(UUID roleId) {
    RoleHead head = mapper.lockRole(roleId);
    if (head == null) {
      throw new MlaaException(ErrorCode.NOT_VISIBLE);
    }
    if (head.organizationId() == null
        || !(head.roleClass().equals("일반") || head.roleClass().equals("승인 전용"))) {
      throw MlaaException.field(
          ErrorCode.VALUE_CHECK_FAILED, "/role_id", "제품 기본 역할은 고치지 못합니다 — 복사해서 만드세요");
    }
    return head;
  }

  private void writeVersion(
      CurrentAccount current,
      UUID roleId,
      int version,
      String name,
      String roleClass,
      String scopeKind,
      Content content,
      @Nullable UUID approvalId,
      String selfWiden) {
    UUID organizationId = current.organizationId();
    mapper.insertVersion(
        roleId,
        version,
        organizationId,
        name,
        current.accountId(),
        Objects.requireNonNull(approvalId),
        selfWiden);
    mapper.insertAllowed(roleId, version, organizationId, content.allowed(), scopeKind, roleClass);
    if (!content.grantable().isEmpty()) {
      mapper.insertGrantable(roleId, version, organizationId, content.grantable(), scopeKind);
    }
  }

  /** 승인에 묶는 입력 — 승인 화면 열기의 요청 지문과 같은 열쇠 */
  private static Map<String, Object> inputs(
      @Nullable UUID roleId,
      @Nullable Integer baseVersion,
      String name,
      String roleClass,
      String scopeKind,
      Content content,
      @Nullable String fingerprint) {
    Map<String, Object> inputs = new HashMap<>();
    inputs.put("allowed_actions", content.allowed());
    inputs.put("base_version", baseVersion);
    inputs.put("grantable_actions", content.grantable());
    inputs.put("impact_fingerprint", fingerprint);
    inputs.put("name", name);
    inputs.put("role_class", roleClass);
    inputs.put("role_id", roleId == null ? null : roleId.toString());
    inputs.put("scope_kind", scopeKind);
    return inputs;
  }

  // ---------------------------------------------------------------- 영향 계산

  private record Impact(
      List<HeldGrant> held,
      List<PreviewItem> items,
      List<OverflowItem> overflow,
      List<String> addedActions,
      List<String> removedActions,
      List<String> addedGrantable,
      List<String> removedGrantable,
      String fingerprint,
      @Nullable UUID roleId,
      int version) {

    boolean widens() {
      return !addedActions.isEmpty() || !addedGrantable.isEmpty();
    }

    static Impact none(Content content) {
      return new Impact(
          List.of(),
          List.of(),
          List.of(),
          content.allowed(),
          List.of(),
          content.grantable(),
          List.of(),
          digest(
              null,
              0,
              List.of(),
              List.of(),
              content.allowed(),
              List.of(),
              content.grantable(),
              List.of()),
          null,
          0);
    }
  }

  private Impact impact(RoleHead head, Content content) {
    List<String> before =
        roles.roleActions(head.id(), head.version()).stream().map(RoleActionRow::actionId).toList();
    List<String> beforeGive = roles.grantableActions(head.id(), head.version());
    List<String> added = minus(content.allowed(), before);
    List<String> removed = minus(before, content.allowed());
    List<String> addedGive = minus(content.grantable(), beforeGive);
    List<String> removedGive = minus(beforeGive, content.grantable());
    List<HeldGrant> held = mapper.heldGrants(head.id());
    List<PreviewItem> items = new ArrayList<>();
    for (HeldGrant g : held) {
      Set<String> other =
          new TreeSet<>(
              mapper.otherActions(g.subjectId(), head.id(), g.scopeKind(), g.projectId()));
      List<String> gained = added.stream().filter(a -> !other.contains(a)).toList();
      List<String> lost = removed.stream().filter(a -> !other.contains(a)).toList();
      if (!gained.isEmpty() || !lost.isEmpty()) {
        items.add(
            new PreviewItem(
                g.subjectId(),
                g.accountDisplay(),
                g.scopeKind(),
                g.projectId(),
                g.projectName(),
                gained,
                lost));
      }
    }
    List<OverflowItem> overflow = new ArrayList<>();
    boolean canGrant = content.allowed().contains("P-GRANT");
    boolean canGrantApprover = content.allowed().contains(APPROVER_GRANT);
    for (DependentGrant d : mapper.dependents(head.id())) {
      String reason = null;
      if (d.targetClass().equals("승인 전용")) {
        if (!canGrantApprover) {
          reason = "승인 역할 주기를 뺌";
        }
      } else if (!canGrant) {
        reason = "역할 주기를 뺌";
      } else {
        Set<String> wanted = new TreeSet<>();
        roles
            .roleActions(d.targetRoleId(), d.targetVersion())
            .forEach(a -> wanted.add(a.actionId()));
        wanted.addAll(roles.grantableActions(d.targetRoleId(), d.targetVersion()));
        wanted.removeAll(content.grantable());
        if (!wanted.isEmpty()) {
          reason = "남에게 줄 수 있음에서 빠짐 — " + wanted.size() + "개";
        }
      }
      if (reason != null) {
        overflow.add(
            new OverflowItem(
                d.grantId(),
                d.accountDisplay(),
                d.scopeKind(),
                d.projectId(),
                d.projectName(),
                reason));
      }
    }
    return new Impact(
        held,
        items,
        overflow,
        added,
        removed,
        addedGive,
        removedGive,
        digest(head.id(), head.version(), items, overflow, added, removed, addedGive, removedGive),
        head.id(),
        head.version());
  }

  private static List<String> minus(List<String> a, List<String> b) {
    return a.stream().filter(x -> !b.contains(x)).sorted().toList();
  }

  /** 영향 지문 — 쪽과 무관한 전체 결과를 키 차례 JSON으로 묶은 SHA-256 */
  private static String digest(
      @Nullable UUID roleId,
      int version,
      List<PreviewItem> items,
      List<OverflowItem> overflow,
      List<String> added,
      List<String> removed,
      List<String> addedGive,
      List<String> removedGive) {
    List<Map<String, Object>> rows = new ArrayList<>();
    for (PreviewItem i : items) {
      Map<String, Object> row = new TreeMap<>();
      row.put("account_id", i.accountId().toString());
      row.put("scope_kind", i.scopeKind());
      row.put("project_id", i.projectId() == null ? null : i.projectId().toString());
      row.put("gained", i.gained());
      row.put("lost", i.lost());
      rows.add(row);
    }
    rows.sort((x, y) -> JSON.writeValueAsString(x).compareTo(JSON.writeValueAsString(y)));
    Map<String, Object> all = new TreeMap<>();
    all.put("items", rows);
    all.put("overflow", overflow.stream().map(o -> o.grantId().toString()).sorted().toList());
    all.put("role_id", roleId == null ? null : roleId.toString());
    all.put("current_version", version);
    all.put("added_actions", added);
    all.put("removed_actions", removed);
    all.put("added_grantable", addedGive);
    all.put("removed_grantable", removedGive);
    try {
      byte[] bytes =
          java.security.MessageDigest.getInstance("SHA-256")
              .digest(
                  JSON.writeValueAsString(all).getBytes(java.nio.charset.StandardCharsets.UTF_8));
      return CodeHasher.hex(bytes);
    } catch (java.security.NoSuchAlgorithmException e) {
      throw new IllegalStateException(e);
    }
  }
}
