package dev.mlaa.foundation.auth.controller;

import dev.mlaa.foundation.auth.config.AgentOAuthProperties;
import dev.mlaa.foundation.auth.domain.AgentClient;
import dev.mlaa.foundation.auth.domain.LoopbackRedirect;
import dev.mlaa.foundation.auth.service.AgentGrantService;
import dev.mlaa.foundation.auth.service.Redirects;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.MlaaException;
import java.net.URI;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.servlet.function.RouterFunction;
import org.springframework.web.servlet.function.RouterFunctions;
import org.springframework.web.servlet.function.ServerRequest;
import org.springframework.web.servlet.function.ServerResponse;

/**
 * 바깥 프로그램이 쓰는 프로토콜 주소 — 메타데이터 둘 · 인가 · 동의. 제품 API 계약(/api/v1) 밖의 OAuth 규격 모양이다. 토큰 · 철회는 보안 사슬의 필터가
 * 받는다.
 */
@Configuration(proxyBeanMethods = false)
class AgentOAuthEndpoints {

  private static final List<String> SCOPES =
      List.of(AgentGrantService.READ, AgentGrantService.WRITE);

  @Bean
  RouterFunction<ServerResponse> agentOAuthRoutes(
      AgentGrantService grants, AgentOAuthProperties oauth) {
    return RouterFunctions.route()
        .GET("/.well-known/oauth-authorization-server", request -> json(server(oauth)))
        .GET(
            "/.well-known/oauth-protected-resource/api/mcp/p/{projectId}",
            request -> resource(oauth, request.pathVariable("projectId")))
        .GET("/api/oauth2/authorize", request -> authorize(grants, oauth, request))
        .GET(
            "/api/oauth2/consent",
            request -> {
              String handle = request.param("request").orElse("");
              return json(grants.consent(current(), handle));
            })
        .POST("/api/oauth2/consent", request -> decide(grants, request))
        .build();
  }

  private static Map<String, Object> server(AgentOAuthProperties oauth) {
    Map<String, Object> body = new LinkedHashMap<>();
    body.put("issuer", oauth.issuer());
    body.put("authorization_endpoint", oauth.issuer() + "/api/oauth2/authorize");
    body.put("token_endpoint", oauth.issuer() + "/api/oauth2/token");
    body.put("revocation_endpoint", oauth.issuer() + "/api/oauth2/revoke");
    body.put("response_types_supported", List.of("code"));
    body.put("grant_types_supported", List.of("authorization_code", "refresh_token"));
    body.put("code_challenge_methods_supported", List.of("S256"));
    body.put("token_endpoint_auth_methods_supported", List.of("none"));
    body.put("revocation_endpoint_auth_methods_supported", List.of("none"));
    body.put("scopes_supported", SCOPES);
    body.put("authorization_response_iss_parameter_supported", true);
    return body;
  }

  /** 프로젝트가 있든 없든 같은 모양 — DB를 보지 않는다 */
  private static ServerResponse resource(AgentOAuthProperties oauth, String projectId) {
    UUID id = oauth.projectOf(oauth.issuer() + "/api/mcp/p/" + projectId);
    if (id == null) {
      return ServerResponse.status(HttpStatus.NOT_FOUND).build();
    }
    Map<String, Object> body = new LinkedHashMap<>();
    body.put("resource", oauth.audience(id));
    body.put("authorization_servers", List.of(oauth.issuer()));
    body.put("bearer_methods_supported", List.of("header"));
    body.put("scopes_supported", SCOPES);
    return json(body);
  }

  /**
   * 인가 요청. 프로그램 · 돌아갈 주소가 확인되기 전의 거절과 대상 거절은 여기서 답하고 어디로도 보내지 않는다. 통과하면 요청을 저장하고 동의 화면으로 요청 ID만 들고
   * 간다.
   */
  private static ServerResponse authorize(
      AgentGrantService grants, AgentOAuthProperties oauth, ServerRequest request) {
    var params = request.params();
    if (params.values().stream().anyMatch(values -> values.size() != 1)) {
      return refuse("invalid_request");
    }
    AgentClient client = grants.client(params.getFirst("client_id"));
    String redirectUri = params.getFirst("redirect_uri");
    if (client == null || !LoopbackRedirect.allowed(redirectUri, client.redirectPath())) {
      return refuse("invalid_request");
    }
    String resource = params.getFirst("resource");
    if (oauth.projectOf(resource) == null) {
      return refuse("invalid_target");
    }
    String state = params.getFirst("state");
    if (state != null && state.length() > 1024) {
      return refuse("invalid_request");
    }
    String scope = params.getFirst("scope");
    Set<String> words =
        scope == null || scope.isBlank() ? Set.copyOf(SCOPES) : Set.of(scope.strip().split("\\s+"));
    String challenge = params.getFirst("code_challenge");
    String error =
        !"code".equals(params.getFirst("response_type"))
            ? "unsupported_response_type"
            : !"S256".equals(params.getFirst("code_challenge_method"))
                    || challenge == null
                    || !challenge.matches("[A-Za-z0-9_-]{43}")
                ? "invalid_request"
                : !SCOPES.containsAll(words) || !words.contains(AgentGrantService.READ)
                    ? "invalid_scope"
                    : null;
    String redirect = java.util.Objects.requireNonNull(redirectUri);
    if (error != null) {
      return found(Redirects.back(redirect, "error", error, state, oauth.issuer()));
    }
    String handle =
        grants.open(
            client,
            redirect,
            String.join(" ", words.stream().sorted().toList()),
            java.util.Objects.requireNonNull(resource),
            state,
            java.util.Objects.requireNonNull(challenge));
    return found(
        oauth.issuer()
            + oauth.consentPage()
            + "?request="
            + URLEncoder.encode(handle, StandardCharsets.UTF_8));
  }

  private static ServerResponse decide(AgentGrantService grants, ServerRequest request)
      throws Exception {
    Map<String, Object> body = request.body(new ParameterizedTypeReference<>() {});
    String handle = text(body, "request");
    String decision = text(body, "decision");
    String redirectTo;
    if ("deny".equals(decision)) {
      redirectTo = grants.deny(current(), handle);
    } else if ("approve".equals(decision) && body.get("scope_write") instanceof Boolean write) {
      redirectTo =
          grants.approve(
              current(), handle, uuid(text(body, "approval_id")), write, text(body, "name"));
    } else {
      throw new MlaaException(ErrorCode.SCHEMA_VIOLATION);
    }
    return json(Map.of("redirect_to", redirectTo));
  }

  private static String text(Map<String, Object> body, String key) {
    if (body.get(key) instanceof String value) {
      return value;
    }
    throw MlaaException.field(ErrorCode.SCHEMA_VIOLATION, "/" + key, "값이 필요합니다");
  }

  private static @Nullable UUID uuid(String value) {
    try {
      return UUID.fromString(value);
    } catch (IllegalArgumentException e) {
      return null;
    }
  }

  private static CurrentAccount current() {
    Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
    if (authentication != null && authentication.getPrincipal() instanceof CurrentAccount account) {
      return account;
    }
    throw new MlaaException(ErrorCode.NOT_VISIBLE);
  }

  private static ServerResponse json(Object body) {
    return ServerResponse.ok().contentType(MediaType.APPLICATION_JSON).body(body);
  }

  private static ServerResponse refuse(String error) {
    return ServerResponse.badRequest()
        .contentType(MediaType.APPLICATION_JSON)
        .body(Map.of("error", error));
  }

  private static ServerResponse found(String location) {
    return ServerResponse.status(HttpStatus.FOUND).location(URI.create(location)).build();
  }
}
