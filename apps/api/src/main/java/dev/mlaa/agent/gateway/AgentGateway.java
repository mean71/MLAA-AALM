package dev.mlaa.agent.gateway;

import dev.mlaa.agent.policy.AgentLimits;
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
 * <p>순서: 동시 실행 자리 → 창 안 호출 한도 → (호출이 가리킨 기록이 연결의 프로젝트 것인가 · 에이전트가 부를 수 있는 행위인가 · 연결이 쓰기를 허용하는가 · 책임
 * 계정이 그 행위를 할 수 있는가) → 도구 실행 → 접근 기록. 접근 기록은 업무 트랜잭션이 끝난 뒤 따로 쓴다 — 미리보기나 되돌려진 호출도 남는다.
 */
@Component
public class AgentGateway {

  private final ObjectProvider<ToolDefinition> definitions;
  private final AuthorizationPort authorization;
  private final RecordAccess records;
  private final ToolCallLog log;
  private final AgentLimits limits;
  private final DbScope scope;
  private final Clock clock;
  private final PlatformTransactionManager transactions;

  AgentGateway(
      ObjectProvider<ToolDefinition> definitions,
      AuthorizationPort authorization,
      RecordAccess records,
      ToolCallLog log,
      AgentLimits limits,
      DbScope scope,
      Clock clock,
      PlatformTransactionManager transactions) {
    this.definitions = definitions;
    this.authorization = authorization;
    this.records = records;
    this.log = log;
    this.limits = limits;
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
  public record ToolList(List<String> tools, @Nullable Integer sourceVersion) {}

  /** 지금 부를 수 있는 도구와 그 판정에 쓴 권한 판 */
  public ToolList tools(AgentConnection connection) {
    return new TransactionTemplate(transactions)
        .execute(status -> {
          scope.organization(connection.organizationId());
          Integer[] version = new Integer[1];
          List<String> names = new ArrayList<>();
          for (ToolDefinition tool : all()) {
            if (callable(connection, tool, version)) {
              names.add(tool.name());
            }
          }
          return new ToolList(List.copyOf(names), version[0]);
        });
  }

  /** 도구를 부른다 — 거절하면 예외, 실행하면 결과. 어느 쪽이든 접근 기록 한 줄이 남는다 */
  public ToolResult call(AgentConnection connection, ToolCall call) {
    ToolDefinition tool = find(call.tool());
    String requestId = requestId(call);
    String action = tool.action(call);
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
    Check check = check(connection, tool, call, action);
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
      boolean denied =
          e instanceof MlaaException m
              && (m.errorCode() == ErrorCode.NOT_VISIBLE
                  || m.errorCode() == ErrorCode.ACTION_NOT_PERMITTED);
      record(
          connection,
          tool,
          action,
          rq,
          denied ? Result.DENIED : Result.FAILED,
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

  private ToolResult run(
      AgentConnection connection, ToolDefinition tool, ToolCall call, boolean preview) {
    TransactionTemplate template = new TransactionTemplate(transactions);
    template.setReadOnly(!tool.writes());
    return template.execute(status -> {
      scope.organization(connection.organizationId());
      ToolResult result = tool.run(connection, call);
      if (preview) {
        status.setRollbackOnly();
      }
      return result;
    });
  }

  /** 관문의 판정 — 거절이면 까닭과 판 */
  private record Check(
      @Nullable Refusal refusal, @Nullable Integer sourceVersion, @Nullable Target target) {}

  private Check check(
      AgentConnection connection, ToolDefinition tool, ToolCall call, String action) {
    return new TransactionTemplate(transactions)
        .execute(status -> {
          scope.organization(connection.organizationId());
          Target target = null;
          UUID recordId = tool.record(call);
          if (recordId != null) {
            RecordAccess.Snapshot snapshot = records.find(recordId, null);
            // 없는 기록과 다른 프로젝트의 기록은 같은 모습으로 거절한다
            if (snapshot == null || !snapshot.projectId().equals(connection.projectId())) {
              return new Check(Refusal.NOT_VISIBLE, null, null);
            }
            target = new Target(snapshot.id(), snapshot.version());
          }
          if (!authorization.agentCallable(action)) {
            return new Check(Refusal.ACTION_NOT_PERMITTED, null, target);
          }
          if (tool.writes() && !connection.writeAllowed()) {
            return new Check(Refusal.OUT_OF_SCOPE, null, target);
          }
          AuthorizationPort.Judgement judgement =
              authorization.judge(connection.account(), action, connection.projectId());
          if (!judgement.allowed()) {
            return new Check(Refusal.PERMISSION_VERSION_CHANGED, judgement.sourceVersion(), target);
          }
          return new Check(null, judgement.sourceVersion(), target);
        });
  }

  private boolean callable(AgentConnection connection, ToolDefinition tool, Integer[] version) {
    if (tool.writes() && !connection.writeAllowed()) {
      return false;
    }
    for (String action : tool.actions()) {
      if (!authorization.agentCallable(action)) {
        continue;
      }
      AuthorizationPort.Judgement judgement =
          authorization.judge(connection.account(), action, connection.projectId());
      version[0] = judgement.sourceVersion();
      if (judgement.allowed()) {
        return true;
      }
    }
    return false;
  }

  private static MlaaException refusal(Check check) {
    return switch (check.refusal) {
      case NOT_VISIBLE -> new MlaaException(ErrorCode.NOT_VISIBLE).audited();
      case ACTION_NOT_PERMITTED ->
          new MlaaException(ErrorCode.ACTION_NOT_PERMITTED, "이 도구는 에이전트가 부를 수 없습니다").audited();
      case OUT_OF_SCOPE ->
          new MlaaException(ErrorCode.ACTION_NOT_PERMITTED, "이 연결은 읽기만 할 수 있습니다").audited();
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
