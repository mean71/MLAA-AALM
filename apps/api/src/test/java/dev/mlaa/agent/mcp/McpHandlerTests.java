package dev.mlaa.agent.mcp;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import dev.mlaa.agent.gateway.AgentConnection;
import dev.mlaa.agent.gateway.AgentGateway;
import dev.mlaa.agent.gateway.ToolCall;
import dev.mlaa.agent.gateway.ToolResult;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.MlaaException;
import io.modelcontextprotocol.common.McpTransportContext;
import io.modelcontextprotocol.spec.McpSchema;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** MCP 어댑터 — 결과 상한과 이어 받기 표지, 도구 목록, 거절의 모양을 DB 없이 본다. */
class McpHandlerTests {

  private final AgentGateway gateway = mock(AgentGateway.class);
  private final AgentInstructions instructions = AgentInstructions.load();
  private final McpHandler handler = new McpHandler(gateway, new JacksonMcpMapper(), instructions);
  private final AgentConnection connection =
      new AgentConnection(
          CurrentAccount.projectConnection(
              UUID.randomUUID(),
              UUID.randomUUID(),
              UUID.randomUUID(),
              UUID.randomUUID(),
              UUID.randomUUID(),
              "작업"),
          UUID.randomUUID(),
          true);
  private final McpTransportContext context =
      McpTransportContext.create(Map.of(McpHandler.CONNECTION, connection));

  private McpSchema.JSONRPCResponse send(String method, Object params) {
    return handler
        .handleRequest(context, new McpSchema.JSONRPCRequest("2.0", method, 1, params))
        .block();
  }

  private McpSchema.CallToolResult call(Map<String, Object> arguments) {
    McpSchema.JSONRPCResponse response =
        send("tools/call", Map.of("name", "record_get", "arguments", arguments));
    assertThat(response.error()).isNull();
    return new JacksonMcpMapper().convertValue(response.result(), McpSchema.CallToolResult.class);
  }

  @Test
  void 결과가_상한을_넘으면_앞부분과_이어_받기_표지를_주고_이어_받으면_나머지를_준다() {
    String big = "가".repeat(McpHandler.MAX_RESULT_CHARS + 10_000);
    when(gateway.call(any(), any())).thenReturn(ToolResult.of(Map.of("text", big)));
    McpSchema.CallToolResult first = call(Map.of("record_id", "x"));
    assertThat(first.isError()).isFalse();
    assertThat(first.meta()).containsEntry("truncated", true);
    int next = ((Number) first.meta().get("next_offset")).intValue();
    assertThat(next).isEqualTo(McpHandler.MAX_RESULT_CHARS);
    assertThat(first.content()).hasSize(2);
    assertThat(((McpSchema.TextContent) first.content().get(0)).text())
        .hasSize(McpHandler.MAX_RESULT_CHARS);

    McpSchema.CallToolResult rest = call(Map.of("record_id", "x", "offset", next));
    assertThat(rest.meta()).isNull();
    String joined =
        ((McpSchema.TextContent) first.content().get(0)).text()
            + ((McpSchema.TextContent) rest.content().get(0)).text();
    assertThat(joined).hasSize(((Number) first.meta().get("total_chars")).intValue());
  }

  @Test
  void 초기화는_안내문_파일의_본문과_판을_준다() {
    McpSchema.JSONRPCResponse response =
        send("initialize", Map.of("protocolVersion", "2025-06-18"));
    McpSchema.InitializeResult result =
        new JacksonMcpMapper().convertValue(response.result(), McpSchema.InitializeResult.class);

    assertThat(result.instructions()).isEqualTo(instructions.text());
    assertThat(result.instructions()).doesNotStartWith("---").contains("request_id");
    assertThat(result.meta()).containsEntry("instructions_version", instructions.version());
  }

  @Test
  void 도구_목록에도_안내문의_판을_싣는다() {
    when(gateway.catalog(any())).thenReturn(new AgentGateway.ToolCatalog(List.of(), 3));
    McpSchema.ListToolsResult result =
        new JacksonMcpMapper()
            .convertValue(send("tools/list", Map.of()).result(), McpSchema.ListToolsResult.class);

    assertThat(result.meta())
        .containsEntry("source_version", 3)
        .containsEntry("instructions_version", instructions.version());
  }

  @Test
  void DB가_문_시간_상한으로_멈추면_범위를_좁히라는_오류를_준다() {
    when(gateway.call(any(), any()))
        .thenThrow(
            new org.springframework.dao.QueryTimeoutException(
                "멈춤", new java.sql.SQLException("canceling statement", "57014")));
    McpSchema.CallToolResult result = call(Map.of("record_id", "x"));

    assertThat(result.isError()).isTrue();
    assertThat(((McpSchema.TextContent) result.content().get(0)).text())
        .contains("statement_timeout")
        .contains("범위를 좁혀");
  }

  @Test
  void 다른_DB_실패는_시간_상한으로_읽지_않는다() {
    when(gateway.call(any(), any()))
        .thenThrow(
            new org.springframework.dao.DataIntegrityViolationException(
                "어긋남", new java.sql.SQLException("violates", "23505")));
    McpSchema.CallToolResult result = call(Map.of("record_id", "x"));

    assertThat(((McpSchema.TextContent) result.content().get(0)).text())
        .contains("internal_error")
        .doesNotContain("statement_timeout");
  }

  @Test
  void 상한_안의_결과는_표지_없이_통째로_준다() {
    when(gateway.call(any(), any())).thenReturn(ToolResult.of(Map.of("ok", true)));
    McpSchema.CallToolResult result = call(Map.of("record_id", "x"));
    assertThat(result.meta()).isNull();
    assertThat(result.content()).hasSize(1);
  }

  @Test
  void 거절은_오류_결과로_돌려주고_값을_되풀이하지_않는다() {
    when(gateway.call(any(), any()))
        .thenThrow(MlaaException.field(ErrorCode.VALUE_CHECK_FAILED, "/title", "조건에 맞지 않습니다"));
    McpSchema.CallToolResult result = call(Map.of("record_id", "x"));
    assertThat(result.isError()).isTrue();
    assertThat(((McpSchema.TextContent) result.content().get(0)).text())
        .contains("value_check_failed");
  }

  @Test
  void 도구_목록은_관문이_낸_도구만_싣는다() {
    when(gateway.catalog(any()))
        .thenReturn(
            new AgentGateway.ToolCatalog(
                List.of(
                    new AgentGateway.ToolView(
                        "record_get", "기록 한 건", Map.of("type", "object", "properties", Map.of()))),
                3));
    McpSchema.JSONRPCResponse response = send("tools/list", Map.of());
    McpSchema.ListToolsResult list =
        new JacksonMcpMapper().convertValue(response.result(), McpSchema.ListToolsResult.class);
    assertThat(list.tools()).extracting(McpSchema.Tool::name).containsExactly("record_get");
  }

  @Test
  void 연결을_확인하지_못하면_오류로_돌려준다() {
    McpSchema.JSONRPCResponse response =
        handler
            .handleRequest(
                McpTransportContext.EMPTY, new McpSchema.JSONRPCRequest("2.0", "ping", 1, Map.of()))
            .block();
    assertThat(response.error()).isNotNull();
  }

  @Test
  void 미리보기를_뜻하는_방식은_도구_호출로_넘어간다() {
    when(gateway.call(any(), any())).thenReturn(ToolResult.of(Map.of("ok", true)));
    send(
        "tools/call",
        Map.of(
            "name", "record_create", "arguments", Map.of("mode", "confirm", "request_id", "r1")));
    org.mockito.ArgumentCaptor<ToolCall> captor =
        org.mockito.ArgumentCaptor.forClass(ToolCall.class);
    org.mockito.Mockito.verify(gateway).call(any(), captor.capture());
    assertThat(captor.getValue().mode()).isEqualTo(ToolCall.Mode.CONFIRM);
    assertThat(captor.getValue().requestId()).isEqualTo("r1");
  }
}
