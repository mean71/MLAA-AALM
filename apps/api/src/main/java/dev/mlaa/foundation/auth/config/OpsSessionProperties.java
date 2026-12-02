package dev.mlaa.foundation.auth.config;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * 서비스 관리자 계정의 세션 상한 — 조직 계정보다 짧게 둔다. 서비스 관리자 계정은 조직 정책의 값과 이 값 가운데 짧은 쪽을 쓴다.
 *
 * @param max 로그인한 뒤 세션이 끝나는 길이
 * @param idle 쓰지 않으면 세션이 끝나는 길이
 */
@ConfigurationProperties("mlaa.ops-session")
public record OpsSessionProperties(
    @DefaultValue("2h") Duration max, @DefaultValue("15m") Duration idle) {}
