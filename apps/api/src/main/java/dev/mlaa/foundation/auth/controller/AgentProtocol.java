package dev.mlaa.foundation.auth.controller;

import dev.mlaa.foundation.auth.config.AgentOAuthProperties;
import dev.mlaa.foundation.auth.domain.AgentClient;
import dev.mlaa.foundation.auth.service.AgentAccessService;
import dev.mlaa.foundation.auth.service.AgentGrantService;
import dev.mlaa.foundation.auth.service.AgentOAuthFailure;
import dev.mlaa.global.port.AgentSecurityPort;
import jakarta.servlet.Filter;
import jakarta.servlet.http.HttpServletRequest;
import java.net.URI;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Supplier;
import org.jspecify.annotations.Nullable;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpMethod;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.AuthenticationProvider;
import org.springframework.security.authentication.ProviderManager;
import org.springframework.security.core.Authentication;
import org.springframework.security.oauth2.core.AuthorizationGrantType;
import org.springframework.security.oauth2.core.ClientAuthenticationMethod;
import org.springframework.security.oauth2.core.OAuth2AccessToken;
import org.springframework.security.oauth2.core.OAuth2AuthenticationException;
import org.springframework.security.oauth2.core.OAuth2RefreshToken;
import org.springframework.security.oauth2.server.authorization.authentication.OAuth2AccessTokenAuthenticationToken;
import org.springframework.security.oauth2.server.authorization.authentication.OAuth2AuthorizationCodeAuthenticationToken;
import org.springframework.security.oauth2.server.authorization.authentication.OAuth2ClientAuthenticationToken;
import org.springframework.security.oauth2.server.authorization.authentication.OAuth2RefreshTokenAuthenticationToken;
import org.springframework.security.oauth2.server.authorization.authentication.OAuth2TokenRevocationAuthenticationToken;
import org.springframework.security.oauth2.server.authorization.client.RegisteredClient;
import org.springframework.security.oauth2.server.authorization.web.OAuth2ClientAuthenticationFilter;
import org.springframework.security.oauth2.server.authorization.web.OAuth2TokenEndpointFilter;
import org.springframework.security.oauth2.server.authorization.web.OAuth2TokenRevocationEndpointFilter;
import org.springframework.security.oauth2.server.authorization.web.authentication.OAuth2AuthorizationCodeAuthenticationConverter;
import org.springframework.security.oauth2.server.authorization.web.authentication.OAuth2RefreshTokenAuthenticationConverter;
import org.springframework.security.web.authentication.AuthenticationConverter;
import org.springframework.security.web.authentication.DelegatingAuthenticationConverter;
import org.springframework.security.web.servlet.util.matcher.PathPatternRequestMatcher;
import org.springframework.security.web.util.matcher.OrRequestMatcher;
import org.springframework.stereotype.Component;

/**
 * 토큰 · 철회 끝점 — 인가 서버 라이브러리의 규격 처리(요청 읽기 · 응답 · 오류 모양)만 쓰고, 설정 묶음은 켜지 않는다. 그래서 켠 것은 여기 적은 것이 전부다: 공개
 * 클라이언트 확인, 인가 코드 · 새로 고침 두 방식, 철회. 무엇을 허용하는지는 {@link AgentGrantService}가 정한다.
 */
@Component
class AgentProtocol implements AgentSecurityPort {

  private static final String TOKEN = "/api/oauth2/token";
  private static final String REVOKE = "/api/oauth2/revoke";

  private final AgentGrantService grants;
  private final AgentAccessService access;
  private final AgentOAuthProperties oauth;
  private final boolean entryOpen;

  AgentProtocol(
      AgentGrantService grants,
      AgentAccessService access,
      AgentOAuthProperties oauth,
      @Value("${mlaa.agent.mcp.enabled:false}") boolean entryOpen) {
    this.grants = grants;
    this.access = access;
    this.oauth = oauth;
    this.entryOpen = entryOpen;
  }

  @Override
  public boolean entryOpen() {
    return entryOpen;
  }

  @Override
  public List<Filter> authorizationServerFilters() {
    AuthenticationManager clients = new ProviderManager(new PublicClients());
    OAuth2ClientAuthenticationFilter client =
        new OAuth2ClientAuthenticationFilter(
            clients,
            new OrRequestMatcher(
                PathPatternRequestMatcher.withDefaults().matcher(HttpMethod.POST, TOKEN),
                PathPatternRequestMatcher.withDefaults().matcher(HttpMethod.POST, REVOKE)));
    client.setAuthenticationConverter(new PublicClientRequest());

    OAuth2TokenEndpointFilter token =
        new OAuth2TokenEndpointFilter(new ProviderManager(new CodeGrant(), new Rotation()), TOKEN);
    token.setAuthenticationConverter(
        new DelegatingAuthenticationConverter(
            List.of(
                new OAuth2AuthorizationCodeAuthenticationConverter(),
                new OAuth2RefreshTokenAuthenticationConverter())));

    OAuth2TokenRevocationEndpointFilter revoke =
        new OAuth2TokenRevocationEndpointFilter(new ProviderManager(new Revocation()), REVOKE);
    return List.of(new AgentRateLimitFilter(grants, oauth), client, token, revoke);
  }

  @Override
  public String allowedOrigin() {
    URI issuer = URI.create(oauth.issuer());
    return issuer.getScheme() + "://" + issuer.getRawAuthority();
  }

  @Override
  public void bearerOnHumanApi(String token) {
    access.bearerOnHumanApi(token);
  }

  /** 비밀 없는 클라이언트 — client_id만 본다. 세션 쿠키로 로그인한 사람은 클라이언트가 아니다(늘 이 값으로 덮는다) */
  private static final class PublicClientRequest implements AuthenticationConverter {
    @Override
    public Authentication convert(HttpServletRequest request) {
      String[] id = request.getParameterValues("client_id");
      return new OAuth2ClientAuthenticationToken(
          id != null && id.length == 1 && !id[0].isBlank() ? id[0] : "none",
          ClientAuthenticationMethod.NONE,
          null,
          Map.of());
    }
  }

  private final class PublicClients implements AuthenticationProvider {
    @Override
    public Authentication authenticate(Authentication authentication) {
      OAuth2ClientAuthenticationToken request = (OAuth2ClientAuthenticationToken) authentication;
      AgentClient client = grants.client(request.getPrincipal().toString());
      if (client == null) {
        throw new OAuth2AuthenticationException("invalid_client");
      }
      RegisteredClient registered =
          RegisteredClient.withId(client.id().toString())
              .clientId(client.id().toString())
              .clientAuthenticationMethod(ClientAuthenticationMethod.NONE)
              .authorizationGrantType(AuthorizationGrantType.AUTHORIZATION_CODE)
              .authorizationGrantType(AuthorizationGrantType.REFRESH_TOKEN)
              .redirectUri("http://127.0.0.1" + client.redirectPath())
              .build();
      return new OAuth2ClientAuthenticationToken(registered, ClientAuthenticationMethod.NONE, null);
    }

    @Override
    public boolean supports(Class<?> authentication) {
      return OAuth2ClientAuthenticationToken.class.isAssignableFrom(authentication);
    }
  }

  private final class CodeGrant implements AuthenticationProvider {
    @Override
    public Authentication authenticate(Authentication authentication) {
      var request = (OAuth2AuthorizationCodeAuthenticationToken) authentication;
      OAuth2ClientAuthenticationToken client = client(request.getPrincipal());
      Map<String, Object> more = request.getAdditionalParameters();
      return issued(
          client,
          () ->
              grants.exchange(
                  id(client),
                  request.getCode(),
                  request.getRedirectUri(),
                  one(more, "code_verifier"),
                  one(more, "resource")));
    }

    @Override
    public boolean supports(Class<?> authentication) {
      return OAuth2AuthorizationCodeAuthenticationToken.class.isAssignableFrom(authentication);
    }
  }

  private final class Rotation implements AuthenticationProvider {
    @Override
    public Authentication authenticate(Authentication authentication) {
      var request = (OAuth2RefreshTokenAuthenticationToken) authentication;
      OAuth2ClientAuthenticationToken client = client(request.getPrincipal());
      return issued(
          client,
          () ->
              grants.refresh(
                  id(client),
                  request.getRefreshToken(),
                  request.getScopes(),
                  one(request.getAdditionalParameters(), "resource")));
    }

    @Override
    public boolean supports(Class<?> authentication) {
      return OAuth2RefreshTokenAuthenticationToken.class.isAssignableFrom(authentication);
    }
  }

  private final class Revocation implements AuthenticationProvider {
    @Override
    public Authentication authenticate(Authentication authentication) {
      var request = (OAuth2TokenRevocationAuthenticationToken) authentication;
      OAuth2ClientAuthenticationToken client = client(request.getPrincipal());
      grants.revoke(id(client), request.getToken());
      // 모르는 값이어도 같은 응답(RFC 7009)
      return request;
    }

    @Override
    public boolean supports(Class<?> authentication) {
      return OAuth2TokenRevocationAuthenticationToken.class.isAssignableFrom(authentication);
    }
  }

  private static OAuth2ClientAuthenticationToken client(Object principal) {
    if (principal instanceof OAuth2ClientAuthenticationToken client && client.isAuthenticated()) {
      return client;
    }
    throw new OAuth2AuthenticationException("invalid_client");
  }

  private static UUID id(OAuth2ClientAuthenticationToken client) {
    RegisteredClient registered = client.getRegisteredClient();
    if (registered == null) {
      throw new OAuth2AuthenticationException("invalid_client");
    }
    return UUID.fromString(registered.getClientId());
  }

  private static @Nullable String one(Map<String, Object> parameters, String name) {
    Object value = parameters.get(name);
    if (value == null || value instanceof String) {
      return (String) value;
    }
    throw new OAuth2AuthenticationException("invalid_request");
  }

  private static Authentication issued(
      OAuth2ClientAuthenticationToken client, Supplier<AgentGrantService.Tokens> grant) {
    AgentGrantService.Tokens tokens;
    try {
      tokens = grant.get();
    } catch (AgentOAuthFailure e) {
      throw new OAuth2AuthenticationException(e.error());
    }
    Instant now = Instant.now();
    Instant expiresAt = tokens.expiresAt().toInstant();
    Set<String> scopes = AgentGrantService.scopes(tokens.write());
    return new OAuth2AccessTokenAuthenticationToken(
        java.util.Objects.requireNonNull(client.getRegisteredClient()),
        client,
        new OAuth2AccessToken(
            OAuth2AccessToken.TokenType.BEARER,
            tokens.access(),
            now.isBefore(expiresAt) ? now : expiresAt.minusSeconds(1),
            expiresAt,
            scopes),
        new OAuth2RefreshToken(tokens.refresh(), now));
  }
}
