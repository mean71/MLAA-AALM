package dev.mlaa.alm.design.detailed.service;

import dev.mlaa.alm.design.detailed.domain.AuthzActionRow;
import dev.mlaa.alm.design.detailed.domain.AuthzCellRow;
import dev.mlaa.alm.design.detailed.domain.AuthzHeadRow;
import dev.mlaa.alm.design.detailed.domain.AuthzRoleRow;
import dev.mlaa.alm.design.detailed.domain.DesignRefRow;
import dev.mlaa.alm.design.detailed.domain.StateMachineRow;
import dev.mlaa.alm.design.detailed.domain.SummaryRow;
import dev.mlaa.alm.design.detailed.dto.DetailedDesignDtos.AuthzAction;
import dev.mlaa.alm.design.detailed.dto.DetailedDesignDtos.AuthzCell;
import dev.mlaa.alm.design.detailed.dto.DetailedDesignDtos.AuthzCounts;
import dev.mlaa.alm.design.detailed.dto.DetailedDesignDtos.AuthzDesignRef;
import dev.mlaa.alm.design.detailed.dto.DetailedDesignDtos.AuthzHead;
import dev.mlaa.alm.design.detailed.dto.DetailedDesignDtos.AuthzMatrix;
import dev.mlaa.alm.design.detailed.dto.DetailedDesignDtos.AuthzRole;
import dev.mlaa.alm.design.detailed.dto.DetailedDesignDtos.DesignFieldFill;
import dev.mlaa.alm.design.detailed.dto.DetailedDesignDtos.DetailedDesignSummary;
import dev.mlaa.alm.design.detailed.dto.DetailedDesignDtos.ModuleSpec;
import dev.mlaa.alm.design.detailed.dto.DetailedDesignDtos.StateMachineCheck;
import dev.mlaa.alm.design.detailed.mapper.DetailedDesignMapper;
import dev.mlaa.foundation.audit.api.AuditLog;
import dev.mlaa.foundation.audit.api.DenyReason;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.DbScope;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.MlaaException;
import dev.mlaa.global.port.AuthorizationPort;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.json.JsonMapper;

/**
 * 상세 설계 현황과 권한 매트릭스 — 설계 기록의 지금 버전을 읽어 수 · 살필 것을 조회 때 센다(저장하지 않는다).
 *
 * <p>권한 매트릭스는 그 프로젝트가 설계한 권한 설계 기록만 읽는다 — 이 서비스의 권한 설정(권한 역할 · 직접 허용)을 읽지 않는다. 쓰기는 기록 엔진의 연산을 그대로
 * 쓴다.
 */
@Service
public class DetailedDesignService {

  private static final String VIEW = "P-VIEW-CONTENT";
  private static final String ALL_ROLES = "*";

  private final DetailedDesignMapper mapper;
  private final AuthorizationPort permissions;
  private final AuditLog audit;
  private final DbScope scope;

  private final JsonMapper json = JsonMapper.builder().build();

  DetailedDesignService(
      DetailedDesignMapper mapper, AuthorizationPort permissions, AuditLog audit, DbScope scope) {
    this.mapper = mapper;
    this.permissions = permissions;
    this.audit = audit;
    this.scope = scope;
  }

  @Transactional(readOnly = true)
  public DetailedDesignSummary summary(CurrentAccount current, UUID projectId) {
    requireVisible(current, projectId);
    SummaryRow counts = mapper.summary(projectId);
    List<StateMachineCheck> checks = new ArrayList<>();
    int states = 0;
    int transitions = 0;
    int unreachable = 0;
    int deadEnd = 0;
    int untested = 0;
    for (StateMachineRow row : mapper.stateMachines(projectId)) {
      List<String> lost = names(row.unreachable());
      List<String> stuck = names(row.deadEnd());
      checks.add(
          new StateMachineCheck(
              row.id(), row.states(), row.transitions(), lost, stuck, row.tested()));
      states += row.states();
      transitions += row.transitions();
      unreachable += lost.size();
      deadEnd += stuck.size();
      untested += row.tested() ? 0 : row.transitions();
    }
    return new DetailedDesignSummary(
        counts.programs(),
        counts.programsWithoutLocation(),
        counts.stateMachines(),
        states,
        transitions,
        unreachable,
        deadEnd,
        untested,
        counts.sequences(),
        counts.authzDesigns(),
        List.of(
            new DesignFieldFill("description", "맡은 일", counts.programsWithDuty()),
            new DesignFieldFill("pgm.input", "입력", counts.programsWithInput()),
            new DesignFieldFill("pgm.logic", "처리 로직", counts.programsWithLogic()),
            new DesignFieldFill("pgm.output", "출력", counts.programsWithOutput()),
            new DesignFieldFill("pgm.exception", "예외 처리", counts.programsWithException()),
            new DesignFieldFill("pgm.perf", "성능 고려", counts.programsWithPerf())),
        counts.programsTested(),
        checks);
  }

  /**
   * 권한 설계 기록 하나의 행렬. 기록을 고르지 않으면 번호가 가장 앞선 것 — 프로젝트에 권한 설계가 없으면 머리가 빈 응답.
   *
   * @param recordId 고른 권한 설계 기록(그 프로젝트의 휴지통 밖 권한 설계가 아니면 찾을 수 없음)
   */
  @Transactional(readOnly = true)
  public AuthzMatrix authzMatrix(CurrentAccount current, UUID projectId, @Nullable UUID recordId) {
    requireVisible(current, projectId);
    List<AuthzDesignRef> designs = new ArrayList<>();
    for (DesignRefRow row : mapper.authzDesigns(projectId)) {
      designs.add(new AuthzDesignRef(row.id(), row.no(), row.title()));
    }
    UUID chosen = recordId != null ? recordId : designs.isEmpty() ? null : designs.get(0).id();
    if (chosen == null) {
      return new AuthzMatrix(
          null, designs, List.of(), List.of(), List.of(), new AuthzCounts(0, 0, 0, 0, 0, 0));
    }
    AuthzHeadRow head = mapper.authzHead(projectId, chosen);
    if (head == null) {
      throw new MlaaException(ErrorCode.NOT_VISIBLE);
    }
    List<AuthzRoleRow> roleRows = mapper.authzRoles(head.id(), head.version());
    List<AuthzActionRow> actionRows = mapper.authzActions(head.id(), head.version());
    List<AuthzCellRow> cellRows = mapper.authzCells(head.id(), head.version());

    Map<String, int[]> perRole = new HashMap<>();
    Set<String> granted = new HashSet<>();
    int yes = 0;
    int conditional = 0;
    int no = 0;
    List<AuthzCell> cells = new ArrayList<>();
    for (AuthzCellRow cell : cellRows) {
      cells.add(
          new AuthzCell(
              cell.actionId(),
              cell.roleId(),
              cell.value(),
              cell.rule(),
              cell.reason(),
              cell.basis()));
      boolean allows = !cell.value().equals("아니오");
      switch (cell.value()) {
        case "예" -> yes++;
        case "조건" -> conditional++;
        default -> no++;
      }
      if (allows) {
        granted.add(cell.actionId());
      }
      List<String> targets = new ArrayList<>();
      if (cell.roleId().equals(ALL_ROLES)) {
        roleRows.forEach(role -> targets.add(role.roleId()));
      } else {
        targets.add(cell.roleId());
      }
      for (String role : targets) {
        int[] count = perRole.computeIfAbsent(role, key -> new int[2]);
        if (cell.value().equals("예")) {
          count[0]++;
        } else if (cell.value().equals("조건")) {
          count[1]++;
        }
      }
    }
    List<AuthzRole> roles = new ArrayList<>();
    for (AuthzRoleRow role : roleRows) {
      int[] count = perRole.getOrDefault(role.roleId(), new int[2]);
      roles.add(
          new AuthzRole(
              role.roleId(),
              role.name(),
              role.scope(),
              role.holder(),
              role.duty(),
              count[0],
              count[1]));
    }
    List<AuthzAction> actions = new ArrayList<>();
    int noRole = 0;
    for (AuthzActionRow action : actionRows) {
      boolean none = !granted.contains(action.actionId());
      noRole += none ? 1 : 0;
      actions.add(
          new AuthzAction(
              action.actionId(),
              action.name(),
              action.humanOnly(),
              action.agent(),
              action.agentRule(),
              action.basis(),
              none));
    }
    Integer approved = head.approvedVersion();
    String state = approved == null ? "초안" : approved == head.version() ? "승인" : "승인 뒤 고침";
    AuthzHead view =
        new AuthzHead(
            head.id(),
            head.no(),
            head.title(),
            head.version(),
            approved,
            state,
            head.system(),
            head.at());
    return new AuthzMatrix(
        view,
        designs,
        roles,
        actions,
        cells,
        new AuthzCounts(roles.size(), actions.size(), yes, conditional, no, noRole));
  }

  /**
   * 모듈 명세 한 장.
   *
   * @param moduleId 모듈 요소(그 프로젝트의 휴지통 밖 모듈이 아니면 찾을 수 없음)
   */
  @Transactional(readOnly = true)
  public ModuleSpec moduleSpec(CurrentAccount current, UUID projectId, UUID moduleId) {
    requireVisible(current, projectId);
    String body = mapper.moduleSpec(projectId, moduleId);
    if (body == null) {
      throw new MlaaException(ErrorCode.NOT_VISIBLE);
    }
    return json.readValue(body, ModuleSpec.class);
  }

  private void requireVisible(CurrentAccount current, UUID projectId) {
    scope.organization(current.organizationId());
    if (!mapper.projectExists(projectId) || !permissions.allowed(current, VIEW, projectId)) {
      audit.denied(current, VIEW, projectId, DenyReason.NOT_VISIBLE);
      throw new MlaaException(ErrorCode.NOT_VISIBLE).audited();
    }
  }

  private static List<String> names(@Nullable String joined) {
    return joined == null || joined.isEmpty() ? List.of() : List.of(joined.split("\n"));
  }
}
