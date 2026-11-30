package dev.mlaa.foundation.account.domain;

import java.time.OffsetDateTime;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 활성화 코드 한 줄과 그 연결 · 계정의 지금 모습. 코드 원문과 해시는 담지 않는다.
 *
 * @param id 활성화 코드
 * @param linkId 코드의 연결
 * @param issuerId 발급자
 * @param memberId 코드의 구성원
 * @param origin 코드 출처 종류
 * @param mailIntent 링크 메일 발행 의도(링크 메일로 보냈을 때만)
 * @param mailState 링크 메일 발송 상태
 * @param usedAt 쓴 시각
 * @param usedDevice 쓴 기기 종류
 * @param usedAuthenticatorId 코드로 등록된 확인 수단
 * @param revokedAt 철회 시각
 * @param expiresAt 기한
 * @param accountId 연결의 계정
 * @param accountKind 연결의 계정 종류
 * @param unlinkedAt 연결의 해제 시각
 */
public record ActivationCodeRow(
    UUID id,
    UUID linkId,
    @Nullable UUID issuerId,
    UUID memberId,
    String origin,
    @Nullable UUID mailIntent,
    @Nullable String mailState,
    @Nullable OffsetDateTime usedAt,
    @Nullable String usedDevice,
    @Nullable UUID usedAuthenticatorId,
    @Nullable OffsetDateTime revokedAt,
    OffsetDateTime expiresAt,
    UUID accountId,
    String accountKind,
    @Nullable OffsetDateTime unlinkedAt) {

  /** 전달 경로 — 링크 메일 발행 의도가 있으면 링크 메일, 없으면 사람이 전달 */
  public String delivery() {
    return mailIntent == null ? "사람 전달" : "링크 메일";
  }
}
