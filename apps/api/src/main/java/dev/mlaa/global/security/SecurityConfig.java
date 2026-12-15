package dev.mlaa.global.security;

import dev.mlaa.global.config.SessionProperties;
import dev.mlaa.global.port.AgentSecurityPort;
import dev.mlaa.global.port.SessionPort;
import jakarta.servlet.Filter;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.access.intercept.AuthorizationFilter;
import org.springframework.security.web.csrf.CookieCsrfTokenRepository;
import org.springframework.security.web.csrf.CsrfFilter;
import org.springframework.security.web.csrf.CsrfTokenRequestAttributeHandler;
import org.springframework.security.web.header.HeaderWriterFilter;
import org.springframework.web.servlet.HandlerExceptionResolver;

/**
 * 보안 필터의 기본 설정. 상태 확인과 로그인 전 연산(공개 조회 · 가입 · 로그인)만 열고 나머지는 모두 로그인을 요구한다.
 *
 * <p>위조 방지 값은 쿠키 XSRF-TOKEN으로 내려 주고, 쓰기는 그 값을 X-XSRF-TOKEN 머리로 그대로 되돌려야 한다(로그인 전 쓰기도 같다). 쿠키는 없는
 * 응답마다 내려 준다 — 화면은 첫 조회에서 받아 쓴다. 서버는 HTTP 세션을 만들지 않는다. 로그인은 세션 쿠키로 확인한다(요청마다 세션 표에서 읽는다).
 *
 * <p>API 응답은 아무 자원도 불러오지 않고 끼워 넣을 수 없다는 내용 보안 정책을 싣는다. 처리기가 같은 머리를 먼저 적으면 그 값이 남는다 — 화면(HTML)을 내는
 * 경로는 그 자리에서 자기 정책을 적는다.
 *
 * <p>로그인 필요(401)와 권한 없음(403)도 다른 실패와 같은 문제 응답으로 나가도록 오류 응답 쪽에 넘긴다.
 */
@Configuration(proxyBeanMethods = false)
public class SecurityConfig {

  /** API 응답의 내용 보안 정책 */
  static final String API_CONTENT_SECURITY_POLICY = "default-src 'none'; frame-ancestors 'none'";

  /** 위조 방지 값의 저장소 — 로그인 · 로그아웃 뒤에 값을 바꿀 때도 쓴다 */
  @Bean
  CookieCsrfTokenRepository csrfTokens() {
    CookieCsrfTokenRepository tokens = CookieCsrfTokenRepository.withHttpOnlyFalse();
    tokens.setCookiePath("/");
    tokens.setCookieCustomizer(cookie -> cookie.sameSite("Lax"));
    return tokens;
  }

  /**
   * 인가 서버 경로 — 인가 · 토큰 · 철회는 로그인 없이 부르고, 동의는 사람의 세션과 위조 방지 값이 있어야 한다(제외는 토큰 · 철회뿐). 틀 안에 넣지 못하게 한다.
   */
  @Bean
  @Order(1)
  SecurityFilterChain authorizationServerChain(
      HttpSecurity http,
      @Qualifier("handlerExceptionResolver") HandlerExceptionResolver problems,
      CookieCsrfTokenRepository tokens,
      SessionPort sessionPort,
      SessionProperties sessionProperties,
      AgentSecurityPort agents)
      throws Exception {
    http.securityMatcher("/api/oauth2/**", "/.well-known/oauth-authorization-server")
        .addFilterAfter(
            new AgentEntryClosedFilter(agents::entryOpen, problems), HeaderWriterFilter.class)
        .authorizeHttpRequests(requests ->
            requests
                .requestMatchers("/api/oauth2/consent")
                .authenticated()
                .anyRequest()
                .permitAll())
        .sessionManagement(
            sessions -> sessions.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
        .csrf(csrf ->
            csrf.csrfTokenRepository(tokens)
                .csrfTokenRequestHandler(new CsrfTokenRequestAttributeHandler())
                .ignoringRequestMatchers("/api/oauth2/token", "/api/oauth2/revoke"))
        .headers(headers ->
            headers.contentSecurityPolicy(csp -> csp.policyDirectives(API_CONTENT_SECURITY_POLICY)))
        .addFilterAfter(new CsrfCookieFilter(), CsrfFilter.class)
        .addFilterBefore(
            new SessionCookieFilter(sessionPort, sessionProperties.cookieName()),
            AuthorizationFilter.class)
        .exceptionHandling(handling ->
            handling
                .authenticationEntryPoint((request, response, ex) ->
                    problems.resolveException(request, response, null, ex))
                .accessDeniedHandler((request, response, ex) ->
                    problems.resolveException(request, response, null, ex)));
    for (Filter filter : agents.authorizationServerFilters()) {
      http.addFilterBefore(filter, AuthorizationFilter.class);
    }
    return http.build();
  }

  /** 에이전트 입구 — 접근 토큰만(확인은 입구가 한다). 세션 쿠키는 보지 않는다 */
  @Bean
  @Order(2)
  SecurityFilterChain agentEntryChain(
      HttpSecurity http,
      @Qualifier("handlerExceptionResolver") HandlerExceptionResolver problems,
      AgentSecurityPort agents)
      throws Exception {
    http.securityMatcher("/api/mcp/**", "/.well-known/oauth-protected-resource/**")
        .addFilterAfter(
            new AgentEntryClosedFilter(agents::entryOpen, problems), HeaderWriterFilter.class)
        .authorizeHttpRequests(requests -> requests.anyRequest().permitAll())
        .sessionManagement(
            sessions -> sessions.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
        .csrf(csrf -> csrf.disable())
        .headers(headers ->
            headers.contentSecurityPolicy(csp -> csp.policyDirectives(API_CONTENT_SECURITY_POLICY)))
        .addFilterBefore(
            new AgentOriginFilter(agents.allowedOrigin(), problems), AuthorizationFilter.class);
    return http.build();
  }

  @Bean
  @Order(3)
  SecurityFilterChain securityFilterChain(
      HttpSecurity http,
      @Qualifier("handlerExceptionResolver") HandlerExceptionResolver problems,
      CookieCsrfTokenRepository tokens,
      SessionPort sessionPort,
      SessionProperties sessionProperties,
      AgentSecurityPort agents)
      throws Exception {
    http.addFilterBefore(new HumanBearerFilter(agents, problems), CsrfFilter.class)
        .authorizeHttpRequests(requests ->
            requests
                .requestMatchers("/actuator/health/**", "/api/v1/public/**")
                .permitAll()
                .requestMatchers(
                    HttpMethod.POST,
                    "/api/v1/auth/email-codes",
                    "/api/v1/auth/email-codes/verify",
                    "/api/v1/auth/signup",
                    "/api/v1/auth/activation/check",
                    "/api/v1/auth/passkeys/options",
                    "/api/v1/auth/passkeys",
                    "/api/v1/auth/sessions/options",
                    "/api/v1/auth/sessions")
                .permitAll()
                .anyRequest()
                .authenticated())
        .headers(headers ->
            headers.contentSecurityPolicy(
                policy -> policy.policyDirectives(API_CONTENT_SECURITY_POLICY)))
        .sessionManagement(
            sessions -> sessions.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
        .csrf(csrf ->
            csrf.csrfTokenRepository(tokens)
                .csrfTokenRequestHandler(new CsrfTokenRequestAttributeHandler()))
        .addFilterAfter(new CsrfCookieFilter(), CsrfFilter.class)
        .addFilterBefore(
            new SessionCookieFilter(sessionPort, sessionProperties.cookieName()),
            AuthorizationFilter.class)
        .exceptionHandling(handling ->
            handling
                .authenticationEntryPoint((request, response, ex) ->
                    problems.resolveException(request, response, null, ex))
                .accessDeniedHandler((request, response, ex) ->
                    problems.resolveException(request, response, null, ex)));
    return http.build();
  }

  /** 기본 사용자를 두지 않는다 — 프레임워크가 임시 비밀번호를 만들어 로그에 찍는 것을 막는다. */
  @Bean
  UserDetailsService noBuiltInUsers() {
    return username -> {
      throw new UsernameNotFoundException("기본 사용자 없음");
    };
  }
}
