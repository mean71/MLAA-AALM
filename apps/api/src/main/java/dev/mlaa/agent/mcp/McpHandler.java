package dev.mlaa.agent.mcp;

import dev.mlaa.agent.gateway.AgentConnection;
import dev.mlaa.agent.gateway.AgentGateway;
import dev.mlaa.agent.gateway.ToolCall;
import dev.mlaa.agent.gateway.ToolResult;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.MlaaException;
import dev.mlaa.global.common.RedactedFailure;
import io.modelcontextprotocol.common.McpTransportContext;
import io.modelcontextprotocol.server.McpStatelessServerHandler;
import io.modelcontextprotocol.spec.McpSchema;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.jspecify.annotations.Nullable;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import reactor.core.publisher.Mono;

/**
 * MCP 요청 처리 — 도구 목록 · 도구 호출을 관문에 잇는다. 도구 목록은 호출마다 이 연결의 유효 권한 안 도구만 만들고(세션이 없다), 호출은 관문이 판정 · 실행 ·
 * 접근 기록을 한다.
 *
 * <p>결과 한 번의 크기는 5만 자까지다. 넘으면 앞부분과 이어 받기 표지(next_offset)를 돌려주고, 같은 인자에 offset을 주어 이어 받는다.
 */
final class McpHandler implements McpStatelessServerHandler {

  /** 도구 호출 결과 한 번의 글자 수 상한 */
  static final int MAX_RESULT_CHARS = 50_000;

  /** 요청 맥락에 연결을 싣는 열쇠 */
  static final String CONNECTION = "mlaa.connection";

  private static final Logger LOG = LoggerFactory.getLogger(McpHandler.class);
  private static final List<String> VERSIONS = List.of("2025-06-18", "2025-03-26", "2024-11-05");

  /** DB가 문 시간 상한으로 멈춘 문의 상태 코드 */
  private static final String QUERY_CANCELED = "57014";

  private final AgentGateway gateway;
  private final JacksonMcpMapper json;
  private final AgentInstructions instructions;

  McpHandler(AgentGateway gateway, JacksonMcpMapper json, AgentInstructions instructions) {
    this.gateway = gateway;
    this.json = json;
    this.instructions = instructions;
  }

  @Override
  public Mono<McpSchema.JSONRPCResponse> handleRequest(
      McpTransportContext context, McpSchema.JSONRPCRequest request) {
    return Mono.fromSupplier(() -> respond(context, request));
  }

  @Override
  public Mono<Void> handleNotification(
      McpTransportContext context, McpSchema.JSONRPCNotification notification) {
    return Mono.empty();
  }

  private McpSchema.JSONRPCResponse respond(
      McpTransportContext context, McpSchema.JSONRPCRequest request) {
    Object connection = context.get(CONNECTION);
    if (!(connection instanceof AgentConnection c)) {
      return failure(request, McpSchema.ErrorCodes.INVALID_REQUEST, "연결을 확인하지 못했습니다");
    }
    return switch (request.method()) {
      case McpSchema.METHOD_INITIALIZE -> ok(request, initialize(request));
      case McpSchema.METHOD_PING -> ok(request, Map.of());
      case McpSchema.METHOD_TOOLS_LIST -> ok(request, list(c));
      case McpSchema.METHOD_TOOLS_CALL -> call(c, request);
      default ->
          failure(
              request, McpSchema.ErrorCodes.METHOD_NOT_FOUND, "지원하지 않는 요청입니다: " + request.method());
    };
  }

  private McpSchema.InitializeResult initialize(McpSchema.JSONRPCRequest request) {
    String asked = null;
    if (request.params() instanceof Map<?, ?> params && params.get("protocolVersion") != null) {
      asked = String.valueOf(params.get("protocolVersion"));
    }
    String version = asked != null && VERSIONS.contains(asked) ? asked : VERSIONS.get(0);
    return new McpSchema.InitializeResult(
        version,
        new McpSchema.ServerCapabilities(
            null, null, null, null, null, new McpSchema.ServerCapabilities.ToolCapabilities(false)),
        new McpSchema.Implementation("mlaa", "1"),
        instructions.text(),
        Map.of("instructions_version", instructions.version()));
  }

  private McpSchema.ListToolsResult list(AgentConnection connection) {
    AgentGateway.ToolCatalog catalog = gateway.catalog(connection);
    List<McpSchema.Tool> tools = new ArrayList<>();
    for (AgentGateway.ToolView view : catalog.tools()) {
      tools.add(
          new McpSchema.Tool(
              view.name(), null, view.description(), view.inputSchema(), null, null, null));
    }
    Map<String, Object> meta = new LinkedHashMap<>();
    meta.put("source_version", catalog.sourceVersion());
    meta.put("instructions_version", instructions.version());
    return new McpSchema.ListToolsResult(tools, null, meta);
  }

  @SuppressWarnings("unchecked")
  private McpSchema.JSONRPCResponse call(
      AgentConnection connection, McpSchema.JSONRPCRequest request) {
    if (!(request.params() instanceof Map<?, ?> params)
        || !(params.get("name") instanceof String name)) {
      return failure(request, McpSchema.ErrorCodes.INVALID_PARAMS, "도구 이름이 필요합니다");
    }
    Object given = params.get("arguments");
    Map<String, Object> arguments =
        given instanceof Map<?, ?> map ? new LinkedHashMap<>((Map<String, Object>) map) : Map.of();
    try {
      int offset = offset(arguments);
      ToolCall call = new ToolCall(name, requestId(arguments), mode(arguments), arguments);
      ToolResult result = gateway.call(connection, call);
      return ok(request, success(result, offset));
    } catch (MlaaException e) {
      return ok(request, error(ToolErrors.of(e)));
    } catch (RuntimeException e) {
      if (timedOut(e)) {
        LOG.warn("에이전트 도구 호출이 문 시간 상한에 닿았다: {}", name);
        return ok(request, error(ToolErrors.timedOut()));
      }
      LOG.error("에이전트 도구 호출이 실패했다: {}", name, RedactedFailure.of(e));
      return ok(request, error(ToolErrors.internal()));
    }
  }

  private McpSchema.CallToolResult success(ToolResult result, int offset) {
    String text = json.writeValueAsStringUnchecked(result.body());
    List<McpSchema.Content> content = new ArrayList<>();
    Map<String, Object> meta = new LinkedHashMap<>();
    int total = text.length();
    if (offset > total) {
      throw bad("offset", "결과의 길이를 넘었습니다");
    }
    int end = Math.min(total, offset + MAX_RESULT_CHARS);
    if (end < total && Character.isHighSurrogate(text.charAt(end - 1))) {
      end--;
    }
    content.add(new McpSchema.TextContent(text.substring(offset, end)));
    Object structured = null;
    if (end < total) {
      meta.put("truncated", true);
      meta.put("next_offset", end);
      meta.put("total_chars", total);
      content.add(
          new McpSchema.TextContent(
              "[이어 받기] 결과가 "
                  + MAX_RESULT_CHARS
                  + "자를 넘어 앞부분만 돌려줬습니다. 같은 인자에 offset="
                  + end
                  + "을 주어 이어 받으세요."));
    } else if (offset == 0) {
      structured = json.convertValue(result.body(), Object.class);
    }
    return new McpSchema.CallToolResult(content, false, structured, meta.isEmpty() ? null : meta);
  }

  private static McpSchema.CallToolResult error(Map<String, Object> body) {
    return new McpSchema.CallToolResult(
        List.of(
            new McpSchema.TextContent(new JacksonMcpMapper().writeValueAsStringUnchecked(body))),
        true,
        body,
        null);
  }

  private static int offset(Map<String, Object> arguments) {
    Object value = arguments.get("offset");
    if (value == null) {
      return 0;
    }
    if (value instanceof Number n && n.intValue() >= 0 && n.doubleValue() == n.intValue()) {
      return n.intValue();
    }
    throw bad("offset", "0 이상의 정수여야 합니다");
  }

  private static @Nullable String requestId(Map<String, Object> arguments) {
    return arguments.get("request_id") instanceof String id ? id : null;
  }

  private static ToolCall.@Nullable Mode mode(Map<String, Object> arguments) {
    Object value = arguments.get("mode");
    if (value == null) {
      return null;
    }
    if ("preview".equals(value)) {
      return ToolCall.Mode.PREVIEW;
    }
    if ("confirm".equals(value)) {
      return ToolCall.Mode.CONFIRM;
    }
    throw bad("mode", "preview 또는 confirm이어야 합니다");
  }

  private static McpSchema.JSONRPCResponse ok(McpSchema.JSONRPCRequest request, Object result) {
    return new McpSchema.JSONRPCResponse(McpSchema.JSONRPC_VERSION, request.id(), result, null);
  }

  private static McpSchema.JSONRPCResponse failure(
      McpSchema.JSONRPCRequest request, int code, String message) {
    return new McpSchema.JSONRPCResponse(
        McpSchema.JSONRPC_VERSION,
        request.id(),
        null,
        new McpSchema.JSONRPCResponse.JSONRPCError(code, message));
  }

  private static MlaaException bad(String field, String message) {
    return MlaaException.field(ErrorCode.SCHEMA_VIOLATION, field, message);
  }

  /** DB가 문 시간 상한으로 멈췄는가 — 원인 사슬에서 그 상태 코드를 찾는다 */
  static boolean timedOut(Throwable e) {
    for (Throwable t = e; t != null; t = t.getCause()) {
      if (t instanceof SQLException sql && QUERY_CANCELED.equals(sql.getSQLState())) {
        return true;
      }
    }
    return false;
  }
}
