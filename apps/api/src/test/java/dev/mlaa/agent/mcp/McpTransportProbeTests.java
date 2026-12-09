package dev.mlaa.agent.mcp;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import io.modelcontextprotocol.common.McpTransportContext;
import io.modelcontextprotocol.spec.McpSchema;
import java.util.Map;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.Test;
import org.springframework.ai.mcp.server.webmvc.transport.WebMvcStatelessServerTransport;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import reactor.core.publisher.Mono;

/** 전송 부품이 경로 변수가 든 주소에 붙는지 재는 시험 — 라이브러리를 직접 쓰는 곳은 이 패키지뿐이다 */
class McpTransportProbeTests {

  @Test
  void 경로_변수_주소에_붙고_추출기가_변수를_받는다() throws Exception {
    AtomicReference<Object> seen = new AtomicReference<>();
    WebMvcStatelessServerTransport transport =
        WebMvcStatelessServerTransport.builder()
            .jsonMapper(new JacksonMcpMapper())
            .messageEndpoint("/api/mcp/p/{projectId}")
            .contextExtractor(request ->
                McpTransportContext.create(Map.of("projectId", request.pathVariable("projectId"))))
            .build();
    transport.setMcpHandler(
        new io.modelcontextprotocol.server.McpStatelessServerHandler() {
          @Override
          public Mono<McpSchema.JSONRPCResponse> handleRequest(
              McpTransportContext context, McpSchema.JSONRPCRequest request) {
            seen.set(context.get("projectId"));
            return Mono.just(
                new McpSchema.JSONRPCResponse("2.0", request.id(), Map.of("ok", true), null));
          }

          @Override
          public Mono<Void> handleNotification(
              McpTransportContext context, McpSchema.JSONRPCNotification notification) {
            return Mono.empty();
          }
        });
    MockMvc mvc = MockMvcBuilders.routerFunctions(transport.getRouterFunction()).build();
    String body = "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"ping\"}";
    String result =
        mvc.perform(
                post("/api/mcp/p/11111111-1111-1111-1111-111111111111")
                    .contentType(MediaType.APPLICATION_JSON)
                    .accept(MediaType.APPLICATION_JSON, MediaType.TEXT_EVENT_STREAM)
                    .content(body))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString();
    System.out.println("PROBE-BODY " + result);
    assertThat(seen.get()).isEqualTo("11111111-1111-1111-1111-111111111111");
  }
}
