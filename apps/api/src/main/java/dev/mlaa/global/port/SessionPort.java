package dev.mlaa.global.port;

import dev.mlaa.global.common.CurrentAccount;
import java.util.Optional;

/** 세션 쿠키의 값으로 지금 계정을 찾는 자리. 인증 모듈이 채운다. */
public interface SessionPort {

  /** 살아 있는 세션이면 그 계정. 없거나 끝났으면 빈 값 */
  Optional<CurrentAccount> resolve(String token);
}
