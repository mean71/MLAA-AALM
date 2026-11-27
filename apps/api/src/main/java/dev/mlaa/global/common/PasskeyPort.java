package dev.mlaa.global.common;

import java.time.Instant;

/**
 * 로그인한 사람의 패스키를 한 번 더 확인하는 자리 — 승인처럼 「지금 이 사람이 맞다」가 필요한 곳이 부른다. 인증 모듈이 채운다.
 *
 * <p>시작에서 받은 도전값에 대한 서명만 통과한다. 도전값은 한 번만 쓰인다.
 */
public interface PasskeyPort {

  /**
   * 재확인의 시작.
   *
   * @param challenge 도전값(16진 글) — 부르는 쪽이 대상과 묶어 저장한다
   * @param publicKeyJson 브라우저의 패스키 호출에 넘길 선택지(JSON 글)
   * @param expiresAt 기한
   */
  record Started(String challenge, String publicKeyJson, Instant expiresAt) {}

  Started start(CurrentAccount current);

  /**
   * 재확인의 끝 — 그 도전값에 대한, 이 계정 연결에 등록된 패스키의 서명일 때만 참. 부르는 쪽이 조직 맥락을 건 트랜잭션 안이어야 한다.
   *
   * @param credentialJson 브라우저가 만든 확인 결과(JSON 글)
   */
  boolean confirm(CurrentAccount current, String challenge, String credentialJson);
}
