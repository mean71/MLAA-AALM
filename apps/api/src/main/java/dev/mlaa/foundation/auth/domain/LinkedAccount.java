package dev.mlaa.foundation.auth.domain;

import java.time.OffsetDateTime;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 계정 연결 하나와 그 계정 · 구성원의 지금 상태.
 *
 * @param linkId 계정 연결
 * @param accountId 계정
 * @param memberId 구성원
 * @param kind 계정 종류
 * @param userHandle 패스키 사용자 핸들(16진 글)
 * @param memberName 구성원 이름
 * @param email 구성원 이메일
 * @param emailVerifiedAt 이메일 인증 시각
 * @param unlinkedAt 연결을 푼 때
 * @param retiredAt 계정을 폐기한 때
 * @param heldAt 구성원 이용을 멈춘 때
 * @param sessionSeconds 세션 유효 시간(초)
 * @param idleSeconds 쉬는 시간 만료(초)
 */
public record LinkedAccount(
    UUID linkId,
    UUID accountId,
    UUID memberId,
    String kind,
    String userHandle,
    String memberName,
    String email,
    @Nullable OffsetDateTime emailVerifiedAt,
    @Nullable OffsetDateTime unlinkedAt,
    @Nullable OffsetDateTime retiredAt,
    @Nullable OffsetDateTime heldAt,
    long sessionSeconds,
    long idleSeconds) {

  /** 로그인하고 쓸 수 있는 상태인가 */
  public boolean usable() {
    return unlinkedAt == null && retiredAt == null && heldAt == null;
  }
}
