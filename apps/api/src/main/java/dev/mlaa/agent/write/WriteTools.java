package dev.mlaa.agent.write;

import dev.mlaa.agent.gateway.AgentConnection;
import dev.mlaa.agent.gateway.ToolCall;
import dev.mlaa.agent.gateway.ToolDefinition;
import dev.mlaa.agent.gateway.ToolResult;
import dev.mlaa.agent.registry.Args;
import dev.mlaa.agent.registry.KindCatalog;
import dev.mlaa.agent.registry.SpecTool;
import dev.mlaa.agent.registry.ToolRegistry;
import dev.mlaa.alm.planning.api.AssignmentDtos;
import dev.mlaa.alm.planning.api.AssignmentDtos.AssignmentView;
import dev.mlaa.alm.planning.api.Assignments;
import dev.mlaa.alm.planning.api.WorkDependencies;
import dev.mlaa.alm.planning.api.WorkDtos.DependencyCreate;
import dev.mlaa.alm.planning.api.WorkDtos.DependencyEnd;
import dev.mlaa.alm.planning.api.WorkDtos.DependencyEnded;
import dev.mlaa.foundation.changerequest.api.ChangeRequests;
import dev.mlaa.foundation.changerequest.api.TraceLinks;
import dev.mlaa.foundation.changerequest.dto.ChangeRequestDtos.Create;
import dev.mlaa.foundation.changerequest.dto.TraceLinkDtos.End;
import dev.mlaa.foundation.changerequest.dto.TraceLinkDtos.Ended;
import dev.mlaa.foundation.changerequest.dto.TraceLinkDtos.Write;
import dev.mlaa.foundation.records.api.RecordAccess;
import dev.mlaa.foundation.records.api.RecordBatchWrites;
import dev.mlaa.foundation.records.api.RecordReads;
import dev.mlaa.foundation.records.api.RecordWrites;
import dev.mlaa.foundation.records.dto.RecordBatchDtos;
import dev.mlaa.foundation.records.dto.RecordBatchDtos.BatchRequest;
import dev.mlaa.foundation.records.dto.RecordBatchDtos.BatchResult;
import dev.mlaa.foundation.records.dto.RecordDtos.BaseVersion;
import dev.mlaa.foundation.records.dto.RecordDtos.Moved;
import dev.mlaa.foundation.records.dto.RecordDtos.RecordCreate;
import dev.mlaa.foundation.records.dto.RecordDtos.RecordUpdate;
import dev.mlaa.foundation.records.dto.RecordDtos.RevertTo;
import dev.mlaa.foundation.records.dto.RecordDtos.Saved;
import dev.mlaa.foundation.records.dto.RecordDtos.VersionItem;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.MlaaException;
import dev.mlaa.global.port.RequestLedgerPort;
import jakarta.validation.Validator;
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

/**
 * 쓰기 도구 열 — 사람 화면과 같은 쓰기 서비스를 부른다. 방식(mode)이 미리보기면(기본) 관문이 같은 호출을 저장 없이 돌리고, 확정이면 요청 ID로 저장한다.
 *
 * <p>요청 열쇠의 연산 ID · 상태 · 입력은 사람 길의 컨트롤러와 같다 — 같은 장부에서 재시도 규칙이 같다.
 */
@Configuration(proxyBeanMethods = false)
class WriteTools {

  private static final String PREVIEW_NO = "확정 때 정해짐";
  private static final String DELETE_REFUSAL = "사람이 하는 지우기입니다 — 범위에서 빼기는 사람 화면에서, 승인본은 변경 요청으로 하세요";
  private static final String RESTORE_REFUSAL = "휴지통에 있는 기록만 꺼낼 수 있습니다 — 폐기를 되돌리는 일은 사람이 합니다";

  private final ToolRegistry registry;
  private final KindCatalog kinds;
  private final RecordWrites writes;
  private final RecordReads reads;
  private final RecordBatchWrites batches;
  private final ChangeRequests changeRequests;
  private final TraceLinks traces;
  private final WorkDependencies dependencies;
  private final Assignments assignments;
  private final RecordAccess access;
  private final Validator validator;
  private final TextGuard guard;

  WriteTools(
      ToolRegistry registry,
      KindCatalog kinds,
      RecordWrites writes,
      RecordReads reads,
      RecordBatchWrites batches,
      ChangeRequests changeRequests,
      TraceLinks traces,
      WorkDependencies dependencies,
      Assignments assignments,
      RecordAccess access,
      Validator validator,
      TextGuard guard) {
    this.registry = registry;
    this.kinds = kinds;
    this.writes = writes;
    this.reads = reads;
    this.batches = batches;
    this.changeRequests = changeRequests;
    this.traces = traces;
    this.dependencies = dependencies;
    this.assignments = assignments;
    this.access = access;
    this.validator = validator;
    this.guard = guard;
  }

  private static boolean confirm(ToolCall call) {
    return call.mode() == ToolCall.Mode.CONFIRM;
  }

  /** 확정이면 사람 길과 같은 요청 열쇠, 미리보기면 없음(장부에 남지 않는다) */
  private RequestLedgerPort.@Nullable Key key(
      ToolCall call, String operation, int status, Object... inputs) {
    if (!confirm(call)) {
      return null;
    }
    String id = call.requestId();
    if (id == null || id.isBlank()) {
      throw Args.bad("request_id", "확정하려면 요청 ID가 필요합니다");
    }
    return RequestLedgerPort.Key.of(id, operation, status, inputs);
  }

  private static Map<String, Object> body(ToolCall call) {
    Map<String, Object> body = new LinkedHashMap<>();
    body.put("mode", confirm(call) ? "confirm" : "preview");
    return body;
  }

  private static UUID recordId(ToolCall call) {
    return new Args(call.arguments()).uuid("record_id");
  }

  private RecordAccess.Snapshot snapshot(UUID id) {
    RecordAccess.Snapshot snapshot = access.find(id, null);
    if (snapshot == null) {
      throw new MlaaException(ErrorCode.NOT_VISIBLE);
    }
    return snapshot;
  }

  private String actionOfKind(@Nullable String kind) {
    String action = kind == null ? null : kinds.action(kind);
    if (action == null) {
      throw Args.bad("kind", "알 수 없는 기록 종류입니다");
    }
    return action;
  }

  @Bean
  ToolDefinition recordCreate() {
    return SpecTool.of(
            registry.get("record_create"),
            kinds,
            (c, call) -> {
              guard.check(call.arguments());
              Args a = new Args(call.arguments());
              RecordCreate request =
                  a.dto(
                      a.only(Set.of("kind", "title", "field_values", "description")),
                      RecordCreate.class,
                      validator);
              actionOfKind(request.kind());
              Saved saved =
                  writes.create(
                      c.account(),
                      c.projectId(),
                      request,
                      key(call, "post_projects_project_id_records", 201, c.projectId(), request));
              Map<String, Object> body = body(call);
              if (confirm(call)) {
                body.put("id", saved.id());
                body.put("version", saved.version());
                body.put("line_keys", saved.lineKeys());
                return ToolResult.of(body, saved.id(), saved.version());
              }
              body.put("valid", true);
              body.put("no", PREVIEW_NO);
              Map<String, Object> will = new LinkedHashMap<>();
              will.put("kind", request.kind());
              will.put("title", request.title());
              will.put("field_values", request.fieldValues());
              will.put("description", request.description());
              body.put("will_create", will);
              return ToolResult.of(body);
            })
        .actionBy(call -> actionOfKind(new Args(call.arguments()).text("kind")));
  }

  @Bean
  ToolDefinition recordUpdate() {
    return SpecTool.of(
            registry.get("record_update"),
            kinds,
            (c, call) -> {
              guard.check(call.arguments());
              Args a = new Args(call.arguments());
              UUID id = a.uuid("record_id");
              RecordUpdate request =
                  a.dto(
                      a.only(
                          Set.of(
                              "base_version", "title", "field_values", "description", "git_link")),
                      RecordUpdate.class,
                      validator);
              Saved saved =
                  writes.update(
                      c.account(),
                      id,
                      request,
                      key(call, "put_records_record_id", 200, id, request));
              Map<String, Object> body = body(call);
              if (confirm(call)) {
                body.put("id", saved.id());
                body.put("version", saved.version());
                body.put("line_keys", saved.lineKeys());
                return ToolResult.of(body, saved.id(), saved.version());
              }
              body.put("valid", true);
              body.put("base_version", request.baseVersion());
              // 같은 트랜잭션 안에서 기준 판과 새 판을 견준다 — 되돌려지므로 저장되지 않는다
              body.put(
                  "changes",
                  saved.version() == request.baseVersion()
                      ? List.of()
                      : reads
                          .compare(c.account(), id, request.baseVersion(), saved.version())
                          .changes());
              return ToolResult.of(body);
            })
        .onRecord(WriteTools::recordId)
        .actionBy(call -> snapshot(recordId(call)).writeAction());
  }

  @Bean
  ToolDefinition recordDelete() {
    return SpecTool.of(
            registry.get("record_delete"),
            kinds,
            (c, call) -> {
              Args a = new Args(call.arguments());
              UUID id = a.uuid("record_id");
              BaseVersion request =
                  a.dto(a.only(Set.of("base_version")), BaseVersion.class, validator);
              Moved moved =
                  writes.delete(
                      c.account(),
                      id,
                      request.baseVersion(),
                      key(call, "post_records_record_id_delete", 200, id, request));
              return moved(call, moved, "trash");
            })
        .onRecord(WriteTools::recordId)
        .actionBy(call -> snapshot(recordId(call)).writeAction())
        .refusing((c, call) -> {
          UUID id = recordId(call);
          RecordAccess.Snapshot snapshot = snapshot(id);
          return approvedBefore(c, snapshot) ? DELETE_REFUSAL : null;
        });
  }

  /** 승인된 적 있는 기록인가 — 지금 승인본이거나 버전 가운데 승인된 것이 있다 */
  private boolean approvedBefore(AgentConnection c, RecordAccess.Snapshot snapshot) {
    if (snapshot.approvedVersion() != null) {
      return true;
    }
    int page = 1;
    while (true) {
      var versions =
          reads.versions(c.account(), snapshot.id(), null, null, null, null, null, page, 100);
      for (VersionItem item : versions.items()) {
        if (item.approved()) {
          return true;
        }
      }
      if (page * 100 >= versions.total() || versions.items().isEmpty()) {
        return false;
      }
      page++;
    }
  }

  @Bean
  ToolDefinition recordRestore() {
    return SpecTool.of(
            registry.get("record_restore"),
            kinds,
            (c, call) -> {
              Args a = new Args(call.arguments());
              UUID id = a.uuid("record_id");
              BaseVersion request =
                  a.dto(a.only(Set.of("base_version")), BaseVersion.class, validator);
              Moved moved =
                  writes.restore(
                      c.account(),
                      id,
                      request.baseVersion(),
                      key(call, "post_records_record_id_restore", 200, id, request));
              return moved(call, moved, "restore");
            })
        .onRecord(WriteTools::recordId)
        .actionBy(call -> snapshot(recordId(call)).writeAction())
        .refusing((c, call) -> snapshot(recordId(call)).trashed() ? null : RESTORE_REFUSAL);
  }

  @Bean
  ToolDefinition recordRevert() {
    return SpecTool.of(
            registry.get("record_revert"),
            kinds,
            (c, call) -> {
              Args a = new Args(call.arguments());
              UUID id = a.uuid("record_id");
              RevertTo request =
                  a.dto(a.only(Set.of("base_version", "to_version")), RevertTo.class, validator);
              Saved saved =
                  writes.revert(
                      c.account(),
                      id,
                      request.baseVersion(),
                      request.toVersion(),
                      key(call, "post_records_record_id_revert", 200, id, request));
              Map<String, Object> body = body(call);
              if (confirm(call)) {
                body.put("id", saved.id());
                body.put("version", saved.version());
                body.put("line_keys", saved.lineKeys());
                return ToolResult.of(body, saved.id(), saved.version());
              }
              body.put("valid", true);
              body.put("base_version", request.baseVersion());
              // 같은 트랜잭션 안에서 지금 판과 되돌린 내용을 견준다 — 되돌려지므로 저장되지 않는다
              body.put(
                  "changes",
                  reads.compare(c.account(), id, request.baseVersion(), saved.version()).changes());
              return ToolResult.of(body);
            })
        .onRecord(WriteTools::recordId)
        .actionBy(call -> snapshot(recordId(call)).writeAction());
  }

  private static ToolResult moved(ToolCall call, Moved moved, String what) {
    Map<String, Object> body = body(call);
    body.put("id", moved.id());
    body.put("version", moved.version());
    if (!confirm(call)) {
      body.put("valid", true);
      body.put("would", what);
    }
    return confirm(call) ? ToolResult.of(body, moved.id(), moved.version()) : ToolResult.of(body);
  }

  @Bean
  ToolDefinition recordsBatch() {
    return SpecTool.of(
            registry.get("records_batch"),
            kinds,
            (c, call) -> {
              guard.check(call.arguments());
              Args a = new Args(call.arguments());
              Map<String, Object> source = new LinkedHashMap<>(a.only(Set.of("items")));
              String mode = a.text("write_mode");
              source.put("mode", mode == null ? "전부 아니면 없음" : mode);
              BatchRequest request = a.dto(source, BatchRequest.class, validator);
              BatchResult result =
                  batches.write(
                      c.account(),
                      c.projectId(),
                      request,
                      key(
                          call,
                          "post_projects_project_id_records_batch",
                          201,
                          c.projectId(),
                          request));
              Map<String, Object> body = body(call);
              body.put("results", result.results());
              return ToolResult.of(body);
            })
        .onRecords(WriteTools::batchRecords)
        .actionBy(this::batchAction);
  }

  /** 일괄의 건에서 새로 만드는 건 — 그 밖의 건은 있는 기록을 가리킨다 */
  private static final String BATCH_CREATE = "만들기";

  /** 목록 칸의 건들 — 모양이 틀리거나 상한을 넘으면 서비스를 부르기 전에 거절한다 */
  private static List<Args> entries(ToolCall call, String name, int max) {
    if (!(call.arguments().get(name) instanceof List<?> list) || list.isEmpty()) {
      throw Args.bad(name, "한 건 이상의 목록이어야 합니다");
    }
    if (list.size() > max) {
      throw Args.bad(name, "한 번에 " + max + "건까지입니다");
    }
    List<Args> entries = new ArrayList<>();
    for (Object entry : list) {
      if (!(entry instanceof Map<?, ?> map)) {
        throw Args.bad(name, "건의 모양이 아닙니다");
      }
      Map<String, Object> values = new LinkedHashMap<>();
      map.forEach((key, value) -> values.put(String.valueOf(key), value));
      entries.add(new Args(values));
    }
    return entries;
  }

  /** 새로 만드는 건이 아닌 건이 가리키는 기록 전부 */
  private static List<UUID> batchRecords(ToolCall call) {
    List<UUID> ids = new ArrayList<>();
    for (Args item : entries(call, "items", RecordBatchDtos.MAX_ITEMS)) {
      if (!BATCH_CREATE.equals(item.text("op"))) {
        UUID id = item.uuidOrNull("record_id");
        if (id != null) {
          ids.add(id);
        }
      }
    }
    return ids;
  }

  /** 일괄 쓰기의 행위 — 모든 건에서 정한다. 만드는 건은 종류로, 그 밖의 건은 가리킨 기록으로(준 종류는 보지 않는다). 하나로 정해지지 않으면 판정하지 않는다 */
  private String batchAction(ToolCall call) {
    Set<String> actions = new LinkedHashSet<>();
    for (Args item : entries(call, "items", RecordBatchDtos.MAX_ITEMS)) {
      if (BATCH_CREATE.equals(item.text("op"))) {
        actions.add(actionOfKind(item.text("kind")));
      } else {
        actions.add(snapshot(item.uuid("record_id")).writeAction());
      }
    }
    if (actions.size() > 1) {
      throw MlaaException.field(
          ErrorCode.VALUE_CHECK_FAILED, "/items", "한 요청의 건은 모두 같은 쓰기 행위여야 합니다");
    }
    return actions.iterator().next();
  }

  @Bean
  ToolDefinition changeRequestCreate() {
    return SpecTool.of(
            registry.get("change_request_create"),
            kinds,
            (c, call) -> {
              guard.check(call.arguments());
              Args a = new Args(call.arguments());
              Create request = a.dto(a.only(Set.of("targets", "reason")), Create.class, validator);
              var changed =
                  changeRequests.create(
                      c.account(),
                      c.projectId(),
                      request,
                      key(
                          call,
                          "post_projects_project_id_change_requests",
                          201,
                          c.projectId(),
                          request));
              Map<String, Object> body = body(call);
              if (confirm(call)) {
                body.put("id", changed.id());
                body.put("version", changed.version());
                return ToolResult.of(body);
              }
              body.put("valid", true);
              body.put("targets", request.targets().size());
              return ToolResult.of(body);
            })
        .onRecords(call ->
            entries(call, "targets", 50).stream().map(target -> target.uuid("target_id")).toList());
  }

  @Bean
  ToolDefinition traceLinkCreate() {
    return SpecTool.of(
            registry.get("trace_link_create"),
            kinds,
            (c, call) -> {
              guard.check(call.arguments());
              Args a = new Args(call.arguments());
              Write request =
                  a.dto(
                      a.only(
                          Set.of(
                              "from_id",
                              "from_ver",
                              "to_id",
                              "to_ver",
                              "kind",
                              "to_clause",
                              "reason")),
                      Write.class,
                      validator);
              var linked =
                  traces.link(c.account(), request, key(call, "post_trace_links", 201, request));
              Map<String, Object> body = body(call);
              if (confirm(call)) {
                body.put("id", linked.id());
                body.put("from_ver", linked.fromVersion());
                body.put("to_ver", linked.toVersion());
                body.put("kind", linked.kind());
              } else {
                body.put("valid", true);
              }
              return ToolResult.of(body);
            })
        .onRecords(call -> {
          Args a = new Args(call.arguments());
          return List.of(a.uuid("from_id"), a.uuid("to_id"));
        })
        .actionBy(call -> snapshot(new Args(call.arguments()).uuid("from_id")).writeAction());
  }

  @Bean
  ToolDefinition traceLinkEnd() {
    return SpecTool.of(
            registry.get("trace_link_end"),
            kinds,
            (c, call) -> {
              Args a = new Args(call.arguments());
              UUID link = a.uuid("trace_link_id");
              End request = new End(a.requiredInteger("base_version"));
              Ended ended =
                  traces.end(
                      c.account(),
                      link,
                      request,
                      key(call, "post_trace_links_trace_link_id_end", 200, link, request));
              Map<String, Object> body = body(call);
              body.put("id", ended.id());
              UUID from = traces.sourceOf(link);
              if (!confirm(call) || from == null) {
                body.put("valid", true);
                body.put("would", "end");
                return ToolResult.of(body);
              }
              body.put("ended_at", ended.endedAt());
              return ToolResult.of(body, from, snapshot(from).version());
            })
        // 링크의 출발 기록이 연결의 프로젝트 것인지 관문이 보고, 행위는 출발 기록 종류의 쓰기 행위다(잇기와 같음)
        .onRecord(call -> traces.sourceOf(new Args(call.arguments()).uuid("trace_link_id")))
        .actionBy(call -> {
          UUID from = traces.sourceOf(new Args(call.arguments()).uuid("trace_link_id"));
          if (from == null) {
            throw new MlaaException(ErrorCode.NOT_VISIBLE);
          }
          return snapshot(from).writeAction();
        });
  }

  @Bean
  ToolDefinition workDependencyCreate() {
    return SpecTool.of(
            registry.get("work_dependency_create"),
            kinds,
            (c, call) -> {
              Args a = new Args(call.arguments());
              UUID id = a.uuid("record_id");
              DependencyCreate request =
                  a.dto(
                      a.only(Set.of("before_id", "kind", "base_version")),
                      DependencyCreate.class,
                      validator);
              var created =
                  dependencies.link(
                      c.account(),
                      id,
                      request,
                      key(call, "post_records_record_id_dependencies", 200, id, request));
              Map<String, Object> body = body(call);
              if (confirm(call)) {
                body.put("id", created.id());
              } else {
                body.put("valid", true);
              }
              return ToolResult.of(body);
            })
        .onRecords(call -> List.of(recordId(call), new Args(call.arguments()).uuid("before_id")));
  }

  @Bean
  ToolDefinition workDependencyEnd() {
    return SpecTool.of(
            registry.get("work_dependency_end"),
            kinds,
            (c, call) -> {
              Args a = new Args(call.arguments());
              UUID dependency = a.uuid("dependency_id");
              DependencyEnd request = new DependencyEnd(a.requiredInteger("base_version"));
              DependencyEnded ended =
                  dependencies.end(
                      c.account(),
                      dependency,
                      request,
                      key(call, "post_dependencies_dependency_id_end", 200, dependency, request));
              Map<String, Object> body = body(call);
              body.put("id", ended.id());
              UUID after = dependencies.successorOf(dependency);
              if (!confirm(call) || after == null) {
                body.put("valid", true);
                body.put("would", "end");
                return ToolResult.of(body);
              }
              body.put("ended_at", ended.endedAt());
              return ToolResult.of(body, after, snapshot(after).version());
            })
        // 의존 줄이 가리키는 뒤 작업이 연결의 프로젝트 것인지 관문이 본다
        .onRecord(
            call -> dependencies.successorOf(new Args(call.arguments()).uuid("dependency_id")));
  }

  /** 담당 정하기가 받는 칸 — 여러 기록을 한 번에 바꾸는 칸은 두지 않는다 */
  private static final Set<String> ASSIGNMENT_ARGUMENTS =
      Set.of("record_id", "member_id", "current_assignment_id", "mode", "request_id");

  /** 입력 모양 검사 — 관문의 판정 전에 부르므로 틀린 모양은 서비스에 닿지 않는다 */
  private static UUID assignmentTarget(ToolCall call) {
    for (String name : call.arguments().keySet()) {
      if (!ASSIGNMENT_ARGUMENTS.contains(name)) {
        throw Args.bad(name, "받지 않는 칸입니다 — 한 번에 기록 하나만 정합니다");
      }
    }
    Args a = new Args(call.arguments());
    UUID record = a.uuid("record_id");
    for (String name : List.of("member_id", "current_assignment_id")) {
      String text = a.text(name);
      if (text != null && text.isBlank()) {
        throw Args.bad(name, "빈 글입니다 — 없으면 null을 주세요");
      }
    }
    return record;
  }

  @Bean
  ToolDefinition assignmentSet() {
    return SpecTool.of(
            registry.get("assignment_set"),
            kinds,
            (c, call) -> {
              Args a = new Args(call.arguments());
              UUID id = assignmentTarget(call);
              AssignmentDtos.Write request =
                  new AssignmentDtos.Write(
                      a.uuidOrNull("member_id"), a.uuidOrNull("current_assignment_id"));
              AssignmentView view =
                  assignments.write(
                      c.account(),
                      id,
                      request,
                      key(call, "put_records_record_id_assignment", 200, id, request));
              Map<String, Object> body = body(call);
              if (!confirm(call)) {
                // 미리보기의 담당 줄 ID는 저장되지 않으므로 싣지 않는다
                body.put("valid", true);
                body.put("would", request.memberId() == null ? "clear" : "assign");
                body.put("shown_assignee", view.shownAssignee());
                return ToolResult.of(body);
              }
              body.put("direct_assignment", view.directAssignment());
              body.put("shown_assignee", view.shownAssignee());
              return ToolResult.of(body, id, snapshot(id).version());
            })
        .onRecord(WriteTools::assignmentTarget);
  }
}
