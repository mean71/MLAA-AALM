package dev.mlaa.agent.context;

import com.fasterxml.jackson.annotation.JsonProperty;
import dev.mlaa.agent.gateway.AgentConnection;
import dev.mlaa.agent.gateway.ToolCall;
import dev.mlaa.agent.gateway.ToolDefinition;
import dev.mlaa.agent.gateway.ToolResult;
import dev.mlaa.agent.registry.Args;
import dev.mlaa.agent.registry.KindCatalog;
import dev.mlaa.agent.registry.SpecTool;
import dev.mlaa.agent.registry.ToolRegistry;
import dev.mlaa.alm.planning.api.AssignmentDtos.AssignmentView;
import dev.mlaa.alm.planning.api.Assignments;
import dev.mlaa.alm.planning.api.DecisionDtos.DecisionPage;
import dev.mlaa.alm.planning.api.DecisionReads;
import dev.mlaa.alm.planning.api.RequirementDtos.AreaPage;
import dev.mlaa.alm.planning.api.RequirementDtos.RequirementPage;
import dev.mlaa.alm.planning.api.RequirementReads;
import dev.mlaa.alm.planning.api.WorkDependencies;
import dev.mlaa.alm.planning.api.WorkDtos.NextWorkPage;
import dev.mlaa.alm.planning.api.WorkDtos.WorkItemPage;
import dev.mlaa.alm.planning.api.WorkItemReads;
import dev.mlaa.foundation.audit.toolcall.ToolCallLog.Target;
import dev.mlaa.foundation.changerequest.api.ChangeRequests;
import dev.mlaa.foundation.changerequest.api.TraceLinks;
import dev.mlaa.foundation.changerequest.dto.ChangeRequestDtos;
import dev.mlaa.foundation.changerequest.dto.TraceLinkDtos;
import dev.mlaa.foundation.project.api.ProjectMembers;
import dev.mlaa.foundation.records.api.RecordAccess;
import dev.mlaa.foundation.records.api.RecordReads;
import dev.mlaa.foundation.records.dto.RecordDtos.RecordPage;
import dev.mlaa.foundation.records.dto.RecordDtos.RecordView;
import dev.mlaa.foundation.records.dto.RecordDtos.VersionPage;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.ListConditions;
import dev.mlaa.global.common.MlaaException;
import dev.mlaa.reporting.docs.api.DocumentViews;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import tools.jackson.databind.json.JsonMapper;

/**
 * 읽기 도구 열여섯 — 컨트롤러를 지나지 않고 사람 화면과 같은 공개 면 메서드를 같은 인자로 부른다. 인자의 프로젝트는 연결의 프로젝트로 채운다(입력에 프로젝트 칸이 없다).
 */
@Configuration(proxyBeanMethods = false)
class ReadTools {

  private static final JsonMapper JSON = JsonMapper.builder().build();

  private final ToolRegistry registry;
  private final KindCatalog kinds;
  private final RecordReads reads;
  private final RequirementReads requirements;
  private final RecordAccess access;
  private final TraceLinks traces;
  private final ChangeRequests changeRequests;
  private final DocumentViews documents;
  private final DecisionReads decisions;
  private final WorkItemReads workItems;
  private final WorkDependencies dependencies;
  private final Assignments assignments;
  private final ProjectMembers members;

  ReadTools(
      ToolRegistry registry,
      KindCatalog kinds,
      RecordReads reads,
      RequirementReads requirements,
      RecordAccess access,
      TraceLinks traces,
      ChangeRequests changeRequests,
      DocumentViews documents,
      DecisionReads decisions,
      WorkItemReads workItems,
      WorkDependencies dependencies,
      Assignments assignments,
      ProjectMembers members) {
    this.registry = registry;
    this.kinds = kinds;
    this.reads = reads;
    this.requirements = requirements;
    this.access = access;
    this.traces = traces;
    this.changeRequests = changeRequests;
    this.documents = documents;
    this.decisions = decisions;
    this.workItems = workItems;
    this.dependencies = dependencies;
    this.assignments = assignments;
    this.members = members;
  }

  private static Args args(ToolCall call) {
    return new Args(call.arguments());
  }

  private static UUID recordId(ToolCall call) {
    return args(call).uuid("record_id");
  }

  @Bean
  ToolDefinition requirementList() {
    return SpecTool.of(
        registry.get("requirement_list"),
        kinds,
        (c, call) -> {
          Args a = args(call);
          RequirementPage page =
              requirements.requirements(
                  c.account(),
                  c.projectId(),
                  a.text("class"),
                  a.text("area_id"),
                  a.text("release"),
                  a.text("moscow"),
                  a.text("state"),
                  a.bool("include_discarded", false),
                  a.text("only"),
                  a.text("include"),
                  a.text("q"),
                  a.text("sort"),
                  a.integer("page", 1),
                  a.integer("size", 50));
          return ToolResult.list(
              page, page.items().stream().map(i -> new Target(i.id(), i.version())).toList());
        });
  }

  @Bean
  ToolDefinition areaList() {
    return SpecTool.of(
        registry.get("area_list"),
        kinds,
        (c, call) -> {
          Args a = args(call);
          AreaPage page =
              requirements.areas(
                  c.account(), c.projectId(), a.bool("include_discarded", false), a.text("use"));
          return ToolResult.list(
              page, page.items().stream().map(i -> new Target(i.id(), i.version())).toList());
        });
  }

  @Bean
  ToolDefinition recordGet() {
    return SpecTool.of(
            registry.get("record_get"),
            kinds,
            (c, call) -> {
              Args a = args(call);
              RecordView view =
                  reads.get(c.account(), a.uuid("record_id"), a.integerOrNull("version"));
              return ToolResult.of(withAssignment(c, view), view.id(), view.version());
            })
        .onRecord(ReadTools::recordId);
  }

  /** 담당을 둘 수 있는 종류면 지금 담당(직접 · 보이는)을 기록 옆에 붙인다 — 담당 정하기에 넣을 지금 담당 줄을 얻는 자리 */
  private Object withAssignment(AgentConnection c, RecordView view) {
    RecordAccess.KindTraits traits = access.kindTraits(view.kind());
    if (traits == null || !traits.assignable()) {
      return view;
    }
    AssignmentView assignment = assignments.get(c.account(), view.id());
    Map<String, Object> body = new LinkedHashMap<>();
    JSON.valueToTree(view).properties().forEach(e -> body.put(e.getKey(), e.getValue()));
    JSON.valueToTree(assignment).properties().forEach(e -> body.put(e.getKey(), e.getValue()));
    return body;
  }

  @Bean
  ToolDefinition recordVersions() {
    return SpecTool.of(
            registry.get("record_versions"),
            kinds,
            (c, call) -> {
              Args a = args(call);
              UUID id = a.uuid("record_id");
              VersionPage page =
                  reads.versions(
                      c.account(),
                      id,
                      null,
                      a.text("q"),
                      a.strings("filter"),
                      a.text("sort"),
                      a.text("group"),
                      a.integer("page", 1),
                      a.integer("size", 50));
              return ToolResult.list(
                  page, page.items().stream().map(i -> new Target(id, i.ver())).toList());
            })
        .onRecord(ReadTools::recordId);
  }

  @Bean
  ToolDefinition recordCompare() {
    return SpecTool.of(
            registry.get("record_compare"),
            kinds,
            (c, call) -> {
              Args a = args(call);
              UUID id = a.uuid("record_id");
              var comparison =
                  reads.compare(
                      c.account(),
                      id,
                      a.requiredInteger("from_version"),
                      a.requiredInteger("to_version"));
              return ToolResult.of(comparison, id, comparison.toVersion());
            })
        .onRecord(ReadTools::recordId);
  }

  @Bean
  ToolDefinition traceLinks() {
    return SpecTool.of(
            registry.get("trace_links"),
            kinds,
            (c, call) -> {
              Args a = args(call);
              UUID id = a.uuid("record_id");
              String direction = a.text("direction");
              if (direction != null && !direction.equals("out") && !direction.equals("in")) {
                throw Args.bad("direction", "out 또는 in이어야 합니다");
              }
              boolean incoming = "in".equals(direction);
              TraceLinkDtos.Page page =
                  traces.list(c.account(), id, incoming, "ended".equals(a.text("include")));
              // 계정이 다른 프로젝트도 볼 수 있어도, 연결은 자기 프로젝트 안의 연결만 본다
              List<TraceLinkDtos.Item> kept = new ArrayList<>();
              for (TraceLinkDtos.Item item : page.items()) {
                UUID other = incoming ? item.fromId() : item.toId();
                if (other == null || sameProject(other, c.projectId())) {
                  kept.add(item);
                }
              }
              return withTarget(
                  new TraceLinkDtos.Page(kept, kept.size(), page.page(), page.size()), id);
            })
        .onRecord(ReadTools::recordId);
  }

  /** 한 기록에 딸린 목록 — 접근 기록의 대상은 그 기록과 지금 버전 */
  private ToolResult withTarget(Object body, UUID recordId) {
    RecordAccess.Snapshot snapshot = access.find(recordId, null);
    return snapshot == null
        ? ToolResult.of(body)
        : ToolResult.of(body, snapshot.id(), snapshot.version());
  }

  private boolean sameProject(UUID recordId, UUID projectId) {
    RecordAccess.Snapshot other = access.find(recordId, null);
    return other != null && other.projectId().equals(projectId);
  }

  @Bean
  ToolDefinition changeRequestList() {
    return SpecTool.of(
        registry.get("change_request_list"),
        kinds,
        (c, call) -> {
          Args a = args(call);
          var query =
              new ChangeRequests.ListQuery(
                  a.text("kind"),
                  a.uuidOrNull("target_id"),
                  a.text("status"),
                  a.text("q"),
                  null,
                  a.text("sort"),
                  null,
                  a.integer("page", 1),
                  a.integer("size", 50));
          return ToolResult.of(changeRequests.list(c.account(), c.projectId(), query));
        });
  }

  @Bean
  ToolDefinition changeRequestGet() {
    return SpecTool.of(
        registry.get("change_request_get"),
        kinds,
        (c, call) -> {
          ChangeRequestDtos.View view = changeRequests.get(c.account(), args(call).uuid("id"));
          // 대상 기록이 이 연결의 프로젝트 것이 아니면 없는 요청과 같은 모습으로 거절한다
          for (ChangeRequestDtos.Target target : view.targets()) {
            if (!sameProject(target.targetId(), c.projectId())) {
              throw new MlaaException(ErrorCode.NOT_VISIBLE);
            }
          }
          return ToolResult.of(view);
        });
  }

  @Bean
  ToolDefinition documentView() {
    return SpecTool.of(
        registry.get("document_view"),
        kinds,
        (c, call) -> {
          Args a = args(call);
          String form = a.text("form");
          if (form == null || form.isBlank()) {
            throw Args.bad("form", "값이 필요합니다");
          }
          return ToolResult.of(
              documents.view(
                  c.account(), c.projectId(), form, a.text("section"), a.text("cursor")));
        });
  }

  @Bean
  ToolDefinition decisionList() {
    return SpecTool.of(
        registry.get("decision_list"),
        kinds,
        (c, call) -> {
          Args a = args(call);
          DecisionPage page =
              decisions.list(
                  c.account(),
                  c.projectId(),
                  a.text("q"),
                  a.strings("filter"),
                  a.text("sort"),
                  a.integer("page", 1),
                  a.integer("size", 50));
          return ToolResult.list(
              page, page.items().stream().map(i -> new Target(i.id(), i.version())).toList());
        });
  }

  @Bean
  ToolDefinition workItemList() {
    return SpecTool.of(
        registry.get("work_item_list"),
        kinds,
        (c, call) -> {
          Args a = args(call);
          WorkItemPage page =
              workItems.list(
                  c.account(),
                  c.projectId(),
                  a.text("q"),
                  a.strings("filter"),
                  a.text("sort"),
                  a.integer("page", 1),
                  a.integer("size", 50));
          return ToolResult.list(
              page, page.items().stream().map(i -> new Target(i.id(), i.version())).toList());
        });
  }

  @Bean
  ToolDefinition workDependencies() {
    return SpecTool.of(
            registry.get("work_dependencies"),
            kinds,
            (c, call) -> {
              Args a = args(call);
              UUID id = a.uuid("record_id");
              return withTarget(
                  dependencies.list(
                      c.account(),
                      id,
                      a.bool("include_ended", false),
                      a.integer("page", 1),
                      a.integer("size", 50)),
                  id);
            })
        .onRecord(ReadTools::recordId);
  }

  @Bean
  ToolDefinition recordList() {
    return SpecTool.of(
        registry.get("record_list"),
        kinds,
        (c, call) -> {
          Args a = args(call);
          RecordPage page =
              reads.list(
                  c.account(),
                  c.projectId(),
                  a.text("kind"),
                  "lines".equals(a.text("include")),
                  a.bool("trash", false),
                  Map.of(),
                  a.text("q"),
                  a.strings("filter"),
                  a.text("sort"),
                  a.text("group"),
                  a.integer("page", 1),
                  a.integer("size", 50));
          return ToolResult.list(
              page, page.items().stream().map(i -> new Target(i.id(), i.version())).toList());
        });
  }

  @Bean
  ToolDefinition nextWork() {
    return SpecTool.of(
        registry.get("next_work"),
        kinds,
        (c, call) -> {
          Args a = args(call);
          NextWorkPage page =
              workItems.next(
                  c.account(), c.projectId(), a.integer("page", 1), a.integer("size", 50));
          return ToolResult.list(
              page, page.items().stream().map(i -> new Target(i.id(), i.version())).toList());
        });
  }

  @Bean
  ToolDefinition workStatus() {
    return SpecTool.of(
            registry.get("work_status"),
            kinds,
            (c, call) -> {
              UUID id = recordId(call);
              var status = workItems.status(c.account(), id);
              RecordAccess.Snapshot snapshot = access.find(id, null);
              if (snapshot == null) {
                throw new MlaaException(ErrorCode.NOT_VISIBLE);
              }
              return ToolResult.of(status, id, snapshot.version());
            })
        .onRecord(ReadTools::recordId);
  }

  /** 구성원 하나에 한 줄 — 메일 · 연락처 칸이 없다 */
  record Member(
      @JsonProperty("member_id") UUID memberId,
      @Nullable String name,
      @JsonProperty("role_ids") List<UUID> roleIds) {}

  record MemberPage(List<Member> items, int total, int page, int size) {}

  @Bean
  ToolDefinition projectMembers() {
    return SpecTool.of(
        registry.get("project_members"),
        kinds,
        (c, call) -> {
          Args a = args(call);
          ListConditions paging =
              ListConditions.of(
                  null, null, null, null, a.integer("page", 1), a.integer("size", 50), Set.of());
          // 화면의 목록은 역할 할당마다 한 줄이다 — 구성원으로 묶고, 담당을 맡을 수 없는 계정(구성원 없음)은 뺀다
          Map<UUID, Set<UUID>> roles = new LinkedHashMap<>();
          Map<UUID, String> names = new LinkedHashMap<>();
          for (ProjectMembers.Assigned row : members.assigned(c.account(), c.projectId())) {
            UUID member = row.memberId();
            if (member != null) {
              roles.computeIfAbsent(member, k -> new LinkedHashSet<>()).add(row.roleId());
              names.putIfAbsent(member, row.name());
            }
          }
          List<Member> all =
              roles.entrySet().stream()
                  .map(
                      e -> new Member(e.getKey(), names.get(e.getKey()), List.copyOf(e.getValue())))
                  .toList();
          List<Member> items = all.stream().skip(paging.offset()).limit(paging.size()).toList();
          return ToolResult.of(new MemberPage(items, all.size(), paging.page(), paging.size()));
        });
  }
}
