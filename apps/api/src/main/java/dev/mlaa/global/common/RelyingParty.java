package dev.mlaa.global.common;

import dev.mlaa.global.config.AuthProperties;
import java.util.Set;
import org.springframework.stereotype.Component;

/** 패스키가 묶이는 서비스의 이름과 요청을 받는 출처 — 환경 설정에서 읽는다. */
@Component
public class RelyingParty {

  private final AuthProperties properties;

  RelyingParty(AuthProperties properties) {
    this.properties = properties;
  }

  public String id() {
    return properties.rpId();
  }

  public String name() {
    return properties.rpName();
  }

  public Set<String> allowedOrigins() {
    return Set.copyOf(properties.allowedOrigins());
  }
}
