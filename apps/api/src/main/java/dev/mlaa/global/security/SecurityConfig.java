package dev.mlaa.global.security;

import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.web.servlet.HandlerExceptionResolver;

/**
 * 보안 필터의 기본 설정. 상태 확인만 열고 나머지는 모두 로그인을 요구한다 — 로그인 수단은 인증 모듈을 만들 때 잇는다.
 *
 * <p>로그인 필요(401)와 권한 없음(403)도 다른 실패와 같은 문제 응답으로 나가도록 오류 응답 쪽에 넘긴다.
 */
@Configuration(proxyBeanMethods = false)
public class SecurityConfig {

  @Bean
  SecurityFilterChain securityFilterChain(
      HttpSecurity http, @Qualifier("handlerExceptionResolver") HandlerExceptionResolver problems)
      throws Exception {
    http.authorizeHttpRequests(requests ->
            requests
                .requestMatchers("/actuator/health/**")
                .permitAll()
                .anyRequest()
                .authenticated())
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
