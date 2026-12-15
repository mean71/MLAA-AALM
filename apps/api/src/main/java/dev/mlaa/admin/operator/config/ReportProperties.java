package dev.mlaa.admin.operator.config;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * 제품 안 문제 보고의 정책 값.
 *
 * @param perAccountDay 한 계정이 하루(서비스 날짜)에 보낼 수 있는 문의 수
 * @param serviceVersion 문의에 붙이는 서비스 버전 — 배포가 넣는다
 */
@ConfigurationProperties("mlaa.operator.report")
public record ReportProperties(
    @DefaultValue("20") int perAccountDay, @DefaultValue("dev") String serviceVersion) {

  public ReportProperties {
    if (perAccountDay < 1) {
      throw new IllegalArgumentException("하루에 보낼 수 있는 문의 수는 1 이상이어야 한다");
    }
    if (serviceVersion.isBlank() || serviceVersion.length() > 500) {
      throw new IllegalArgumentException("서비스 버전은 1자 이상 500자 이하여야 한다");
    }
  }
}
