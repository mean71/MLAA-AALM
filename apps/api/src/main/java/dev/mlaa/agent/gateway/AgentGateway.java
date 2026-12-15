package dev.mlaa.agent.gateway;

import dev.mlaa.agent.policy.AgentLimits;
import dev.mlaa.agent.policy.AgentProperties;
import dev.mlaa.agent.policy.AgentRejection;
import dev.mlaa.foundation.audit.toolcall.ToolCallLog;
import dev.mlaa.foundation.audit.toolcall.ToolCallLog.Refusal;
import dev.mlaa.foundation.audit.toolcall.ToolCallLog.Result;
import dev.mlaa.foundation.audit.toolcall.ToolCallLog.Target;
import dev.mlaa.foundation.records.api.RecordAccess;
import dev.mlaa.global.common.DbScope;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.Ids;
import dev.mlaa.global.common.MlaaException;
import dev.mlaa.global.port.AuthorizationPort;
import java.time.Clock;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.jspecify.annotations.Nullable;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * 에이전트가 도구를 부르는 길의 관문. 모든 호출이 여기를 지난다 — 사람의 요청은 지나지 않는다.
 *
 * <p>순서: 동시 실행 자리 → 창 안 호출 한도 → (호출이 가리킨 기록이 모두 연결의 프로젝트 것인가 · 에이전트가 부를 수 있는 행위인가 · 연결이 쓰기를 허용하는가 ·
 * 책임 계정이 그 행위를 할 수 있는가) → 도구 실행 → 접근 기록. 접근 기록은 업무 트랜잭션이 끝난 뒤 따로 쓴다 — 미리보기나 되돌려진 호출도 남는다.
 */
@Component
public class AgentGateway {

  private final ObjectProvider<ToolDefinition> definitions;
  private final AuthorizationPort authorization;
  private final RecordAccess records;
  private final ToolCallLog log;
  private final AgentLimits limits;
  private final AgentProperties properties;
  private final DbScope scope;
  private final Clock clock;
  private final PlatformTransactionManager transactions;

  AgentGateway(
      ObjectProvider<ToolDefinition> definitions,
      AuthorizationPort authorization,
      RecordAccess records,
      ToolCallLog log,
      AgentLimits limits,
      AgentProperties properties,
      DbScope scope,
      Clock clock,
      PlatformTransactionManager transactions) {
    this.definitions = definitions;
    this.authorization = authorization;
    this.records = records;
    this.log = log;
    this.limits = limits;
    this.properties = properties;
    this.scope = scope;
    this.clock = clock;
    this.transactions = transactions;
  }

  /**
   * 도구 목록 — 이 연결이 지금 부를 수 있는 도구만, 권한 판과 함께.
   *
   * @param tools 도구 이름들
   * @param sourceVersion 판정에 쓴 조직의 권한 판 — 권한이 바뀌면 달라진다
   */
  public record ToolList(
      List<String> tools, @Nullable Integer sourceVersion, Set<String> allowedActions) {}

  /** 도구 목록에 싣을 도구와 그 입력 모양 */
  public record ToolView(
      String name, String description, java.util.Map<String, Object> inputSchema) {}

  /** 도구 목록에 싣을 것 — 이 연결이 지금 부를 수 있는 도구마다 이름 · 설명 · 입력 모양, 권한 판과 함께 */
  public record ToolCatalog(List<ToolView> tools, @Nullable Integer sourceVersion) {}

  /** 지금 부를 수 있는 도구와 그 판정에 쓴 권한 판 */
  public ToolList tools(AgentConnection connection) {
    return new TransactionTemplate(transactions)
        .execute(status -> {
          scope.organization(connection.organizationId());
          return listed(connection);
        });
  }

  /** 지금 부를 수 있는 도구를 입력 모양과 함께 — 값 목록(종류)은 이 연결이 할 수 있는 행위 안으로 줄어든다 */
  public ToolCatalog catalog(AgentConnection connection) {
    return new TransactionTemplate(transactions)
        .execute(status -> {
          scope.organization(connection.organizationId());
          ToolList list = listed(connection);
          Set<String> names = Set.copyOf(list.tools());
          List<ToolView> views = new ArrayList<>();
          for (ToolDefinition tool : all()) {
            if (names.contains(tool.name())) {
              views.add(
                  new ToolView(
                      tool.name(), tool.description(), tool.inputSchema(list.allowedActions())));
            }
          }
          return new ToolCatalog(List.copyOf(views), list.sourceVersion());
        });
  }

  private ToolList listed(AgentConnection connection) {
    Integer[] version = new Integer[1];
    java.util.Map<String, Boolean> judged = new java.util.HashMap<>();
    List<String> names = new ArrayList<>();
    for (ToolDefinition tool : all()) {
      if (callable(connection, tool, version, judged)) {
        names.add(tool.name());
      }
    }
    Set<String> allowed =
        judged.entrySet().stream()
            .filter(java.util.Map.Entry::getValue)
            .map(java.util.Map.Entry::getKey)
            .collect(Collectors.toUnmodifiableSet());
    return new ToolList(List.copyOf(names), version[0], allowed);
  }

  /** 도구를 부른다 — 거절하면 예외, 실행하면 결과. 어느 쪽이든 접근 기록 한 줄이 남는다 */
  public ToolResult call(AgentConnection connection, ToolCall call) {
    ToolDefinition tool = find(call.tool());
    String requestId = requestId(call);
    // 호출이 가리킨 기록이나 종류로 정해지는 행위는 관문 판정 안에서 정한다 — 한도에 걸린 호출은 도구의 첫 행위로 남긴다
    String action = tool.actions().get(0);
    UUID connectionId = connection.connectionId();
    try {
      limits.acquire(connectionId);
    } catch (AgentRejection e) {
      record(connection, tool, action, requestId, Result.DENIED, null, null, List.of());
      throw e;
    }
    try {
      return guarded(connection, tool, call, action, requestId);
    } finally {
      limits.release(connectionId);
    }
  }

  private ToolResult guarded(
      AgentConnection connection, ToolDefinition tool, ToolCall call, String action, String rq) {
    UUID organizationId = connection.organizationId();
    try {
      limits.check(organizationId, connection.connectionId(), tool.heavy(), heavyNames());
    } catch (AgentRejection e) {
      record(connection, tool, action, rq, Result.DENIED, null, null, List.of());
      throw e;
    }
    boolean preview = tool.writes() && call.mode() != ToolCall.Mode.CONFIRM;
    Check check;
    try {
      check = check(connection, tool, call, action);
    } catch (RuntimeException e) {
      // 판정 전에 입력 모양으로 거절한 호출도 접근 기록에 남는다
      record(connection, tool, action, rq, resultOf(e), null, null, List.of());
      throw e;
    }
    action = check.action;
    if (check.refusal != null) {
      log.denied(
          connection.account(), action, connection.projectId(), check.refusal, check.sourceVersion);
      record(connection, tool, action, rq, Result.DENIED, null, null, List.of());
      throw refusal(check);
    }
    Target known = check.target;
    ToolResult result;
    try {
      result = run(connection, tool, call, preview);
    } catch (RuntimeException e) {
      record(
          connection,
          tool,
          action,
          rq,
          resultOf(e),
          known == null ? null : known.recordId(),
          known == null ? null : known.version(),
          List.of());
      throw e;
    }
    if (preview) {
      // 되돌린 처리의 결과 대상은 저장되지 않았다 — 이미 있던 기록만 남긴다
      record(
          connection,
          tool,
          action,
          rq,
          Result.PREVIEW,
          known == null ? null : known.recordId(),
          known == null ? null : known.version(),
          List.of());
    } else {
      record(
          connection,
          tool,
          action,
          rq,
          Result.ALLOWED,
          result.target(),
          result.targetVersion(),
          result.returned());
    }
    return result;
  }

  private static Result resultOf(RuntimeException e) {
    boolean denied =
        e instanceof MlaaException m
            && (m.errorCode() == ErrorCode.NOT_VISIBLE
                || m.errorCode() == ErrorCode.ACTION_NOT_PERMITTED);
    return denied ? Result.DENIED : Result.FAILED;
  }

  private ToolResult run(
      AgentConnection connection, ToolDefinition tool, ToolCall call, boolean preview) {
    TransactionTemplate template = new TransactionTemplate(transactions);
    template.setReadOnly(!tool.writes());
    return template.execute(status -> {
      scope.organization(connection.organizationId());
      // 도구 하나가 DB를 오래 붙잡지 않게 — 넘는 문은 DB가 멈추고 호출은 실패로 남는다(사람 요청에는 걸지 않는다)
      scope.statementTimeout(properties.statementTimeout());
      ToolResult result = tool.run(connection, call);
      if (preview) {
        status.setRollbackOnly();
      }
      return result;
    });
  }

  /** 관문의 판정 — 거절이면 까닭과 판 */
  private record Check(
      @Nullable Refusal refusal,
      @Nullable Integer sourceVersion,
      @Nullable Target target,
      String action,
      @Nullable String message) {}

  private Check check(
      AgentConnection connection, ToolDefinition tool, ToolCall call, String action) {
    return new TransactionTemplate(transactions)
        .execute(status -> {
          scope.organization(connection.organizationId());
          Target target = null;
          for (UUID recordId : tool.records(call)) {
            RecordAccess.Snapshot snapshot = records.find(recordId, null);
            // 없는 기록과 다른 프로젝트의 기록은 같은 모습으로 거절한다
            if (snapshot == null || !snapshot.projectId().equals(connection.projectId())) {
              return new Check(Refusal.NOT_VISIBLE, null, null, action, null);
            }
            if (target == null) {
              target = new Target(snapshot.id(), snapshot.version());
            }
          }
          String resolved = tool.action(call);
          if (!authorization.agentCallable(resolved)) {
            return new Check(Refusal.ACTION_NOT_PERMITTED, null, target, resolved, null);
          }
          if (tool.writes() && !connection.writeAllowed()) {
            return new Check(Refusal.OUT_OF_SCOPE, null, target, resolved, null);
          }
          AuthorizationPort.Judgement judgement =
              authorization.judge(connection.account(), resolved, connection.projectId());
          if (!judgement.allowed()) {
            return new Check(
                Refusal.PERMISSION_VERSION_CHANGED,
                judgement.sourceVersion(),
                target,
                resolved,
                null);
          }
          String rule = tool.refusal(connection, call);
          if (rule != null) {
            return new Check(
                Refusal.OUT_OF_SCOPE, judgement.sourceVersion(), target, resolved, rule);
          }
          return new Check(null, judgement.sourceVersion(), target, resolved, null);
        });
  }

  private boolean callable(
      AgentConnection connection,
      ToolDefinition tool,
      Integer[] version,
      java.util.Map<String, Boolean> judged) {
    if (tool.writes() && !connection.writeAllowed()) {
      return false;
    }
    boolean any = false;
    for (String action : tool.actions()) {
      Boolean known = judged.get(action);
      if (known == null) {
        known = false;
        if (authorization.agentCallable(action)) {
          AuthorizationPort.Judgement judgement =
              authorization.judge(connection.account(), action, connection.projectId());
          version[0] = judgement.sourceVersion();
          known = judgement.allowed();
        }
        judged.put(action, known);
      }
      any |= known;
    }
    return any;
  }

  private static MlaaException refusal(Check check) {
    return switch (check.refusal) {
      case NOT_VISIBLE -> new MlaaException(ErrorCode.NOT_VISIBLE).audited();
      case ACTION_NOT_PERMITTED ->
          new MlaaException(ErrorCode.ACTION_NOT_PERMITTED, "이 도구는 에이전트가 부를 수 없습니다").audited();
      case OUT_OF_SCOPE ->
          new MlaaException(
                  ErrorCode.ACTION_NOT_PERMITTED,
                  check.message == null ? "이 연결은 읽기만 할 수 있습니다" : check.message)
              .audited();
      case PERMISSION_VERSION_CHANGED ->
          new MlaaException(
                  ErrorCode.ACTION_NOT_PERMITTED,
                  "권한 버전이 바뀜 — 도구 목록을 다시 받으세요 (권한 판 " + check.sourceVersion + ")")
              .audited();
    };
  }

  private void record(
      AgentConnection connection,
      ToolDefinition tool,
      String action,
      String requestId,
      Result result,
      @Nullable UUID targetId,
      @Nullable Integer targetVersion,
      List<Target> returned) {
    Target target = targetId == null ? null : new Target(targetId, targetVersion);
    log.write(
        new ToolCallLog.Entry(
            connection.organizationId(),
            connection.connectionId(),
            requestId,
            tool.name(),
            action,
            target,
            clock.instant(),
            result,
            returned));
  }

  private String requestId(ToolCall call) {
    String id = call.requestId();
    if (id == null || id.isBlank()) {
      return Ids.next().toString();
    }
    if (id.length() > ToolCall.REQUEST_ID_MAX) {
      throw MlaaException.field(
          ErrorCode.SCHEMA_VIOLATION, "request_id", "요청 ID는 " + ToolCall.REQUEST_ID_MAX + "자까지입니다");
    }
    return id;
  }

  private ToolDefinition find(String name) {
    return all().stream()
        .filter(t -> t.name().equals(name))
        .findFirst()
        .orElseThrow(() -> MlaaException.field(ErrorCode.SCHEMA_VIOLATION, "tool", "알 수 없는 도구입니다"));
  }

  private Set<String> heavyNames() {
    return all().stream()
        .filter(ToolDefinition::heavy)
        .map(ToolDefinition::name)
        .collect(Collectors.toSet());
  }

  private List<ToolDefinition> all() {
    return definitions.orderedStream().toList();
  }
}
