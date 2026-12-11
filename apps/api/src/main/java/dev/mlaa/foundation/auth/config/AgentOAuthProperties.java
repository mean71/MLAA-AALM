package dev.mlaa.foundation.auth.config;

import java.time.Duration;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.jspecify.annotations.Nullable;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * 에이전트 인가의 설정.
 *
 * @param issuer 발급자 주소(끝 빗금 없음) — 요청의 Host · 전달 머리에서 만들지 않는다
 * @param consentPage 동의 화면의 주소(발급자 아래의 경로) — 인가 요청 ID를 request 값으로 붙여 보낸다
 * @param requestTtl 동의 전 인가 요청의 기한
 * @param codeTtl 인가 코드의 기한
 * @param accessTtl 접근 토큰의 기한
 * @param idleTtl 새로 고침을 이 기간 안 하면 끊김
 * @param maxTtl 동의한 때부터의 최대 기간
 * @param reuseGrace 바로 앞 새로 고침 토큰이 다시 왔을 때 같은 쌍을 돌려주는 시간
 * @param sourceLimit 출발지 하나가 1분에 부를 수 있는 인가 · 토큰 · 철회 요청 수(끝점마다)
 * @param clientLimit 프로그램 하나가 1분에 부를 수 있는 수(끝점마다)
 */
@ConfigurationProperties("mlaa.agent.oauth")
public record AgentOAuthProperties(
    @DefaultValue("http://localhost:8080") String issuer,
    @DefaultValue("/agent-consent") String consentPage,
    @DefaultValue("10m") Duration requestTtl,
    @DefaultValue("60s") Duration codeTtl,
    @DefaultValue("15m") Duration accessTtl,
    @DefaultValue("7d") Duration idleTtl,
    @DefaultValue("30d") Duration maxTtl,
    @DefaultValue("10s") Duration reuseGrace,
    @DefaultValue("30") int sourceLimit,
    @DefaultValue("300") int clientLimit) {

  private static final Pattern PROJECT_PATH =
      Pattern.compile("/api/mcp/p/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})");

  public AgentOAuthProperties {
    if (issuer.endsWith("/")) {
      throw new IllegalArgumentException("발급자 주소는 빗금으로 끝나지 않아야 한다");
    }
  }

  /** 프로젝트 하나의 MCP 주소 — 토큰의 대상 */
  public String audience(UUID projectId) {
    return issuer + "/api/mcp/p/" + projectId;
  }

  /** 대상 주소가 우리 MCP 주소 모양이면 그 프로젝트, 아니면 null */
  public @Nullable UUID projectOf(@Nullable String resource) {
    if (resource == null || !resource.startsWith(issuer)) {
      return null;
    }
    Matcher path = PROJECT_PATH.matcher(resource.substring(issuer.length()));
    return path.matches() ? UUID.fromString(path.group(1)) : null;
  }
}
