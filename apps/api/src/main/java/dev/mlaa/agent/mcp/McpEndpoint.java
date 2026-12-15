package dev.mlaa.agent.mcp;

import dev.mlaa.agent.gateway.AgentConnection;
import dev.mlaa.agent.gateway.AgentGateway;
import dev.mlaa.agent.gateway.ConnectionResolver;
import dev.mlaa.global.common.LogFields;
import io.modelcontextprotocol.common.McpTransportContext;
import java.util.Map;
import java.util.UUID;
import org.springframework.ai.mcp.server.webmvc.transport.WebMvcStatelessServerTransport;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.web.servlet.function.RouterFunction;
import org.springframework.web.servlet.function.ServerResponse;

/**
 * 원격 MCP 끝점 {@code /api/mcp/p/{projectId}} — 설정 {@code mlaa.agent.mcp.enabled}가 참일 때만 등록한다(기본 꺼짐).
 *
 * <p>끝점은 호출한 연결을 {@link ConnectionResolver}로 확인한 뒤에만 관문에 닿는다. 그 자리를 채우는 인증 사슬이 없으면 켜지지 않는다 — 인증 없이
 * 열린 끝점을 만들지 않는다.
 */
@Configuration(proxyBeanMethods = false)
@ConditionalOnProperty(prefix = "mlaa.agent.mcp", name = "enabled", havingValue = "true")
class McpEndpoint {

  /** 끝점 주소 — 프로젝트가 주소에 들어 있어 토큰의 대상과 한 값이다 */
  static final String PATH = "/api/mcp/p/{projectId}";

  private static final String ATTRIBUTE = "mlaa.agent.connection";

  @Bean
  RouterFunction<ServerResponse> mcpRoutes(
      AgentGateway gateway, ObjectProvider<ConnectionResolver> resolvers) {
    ConnectionResolver resolver = resolvers.getIfAvailable();
    if (resolver == null) {
      throw new IllegalStateException(
          "mlaa.agent.mcp.enabled가 참이지만 연결을 확인하는 인증 사슬이 없다 — 인증 없이 끝점을 열지 않는다");
    }
    JacksonMcpMapper json = new JacksonMcpMapper();
    WebMvcStatelessServerTransport transport =
        WebMvcStatelessServerTransport.builder()
            .jsonMapper(json)
            .messageEndpoint(PATH)
            .contextExtractor(request ->
                McpTransportContext.create(
                    Map.of(McpHandler.CONNECTION, request.attribute(ATTRIBUTE).orElseThrow())))
            .build();
    transport.setMcpHandler(new McpHandler(gateway, json, AgentInstructions.load()));
    return transport
        .getRouterFunction()
        .filter((request, next) -> {
          UUID projectId;
          try {
            projectId = UUID.fromString(request.pathVariable("projectId"));
          } catch (IllegalArgumentException e) {
            return ServerResponse.status(HttpStatus.NOT_FOUND).build();
          }
          AgentConnection connection = resolver.resolve(projectId, request.servletRequest());
          if (connection == null || !connection.projectId().equals(projectId)) {
            return ServerResponse.status(HttpStatus.UNAUTHORIZED)
                .header(HttpHeaders.WWW_AUTHENTICATE, resolver.challenge(projectId))
                .build();
          }
          request.attributes().put(ATTRIBUTE, connection);
          LogFields.bindPrincipal(connection.account());
          return next.handle(request);
        });
  }
}
