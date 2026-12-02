package dev.mlaa.foundation.account.domain;

import java.time.OffsetDateTime;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 조직의 계정 한 줄 — 지금 연결(linkId)과 마지막으로 연결된 구성원.
 *
 * @param id 계정
 * @param kind 계정 종류
 * @param retiredAt 폐기한 때
 * @param issuerId 발급한 계정
 * @param linkId 지금 연결(없으면 연결 없음)
 * @param memberId 마지막으로 연결된 구성원
 * @param memberName 구성원 이름
 * @param email 구성원 이메일
 * @param phone 구성원 전화
 * @param emailVerifiedAt 이메일 인증 시각
 * @param unlinkedAt 마지막 연결의 해제 시각(지금 연결이면 없음)
 */
public record OrgAccountRow(
    UUID id,
    String kind,
    @Nullable OffsetDateTime retiredAt,
    @Nullable UUID issuerId,
    @Nullable UUID linkId,
    @Nullable UUID memberId,
    @Nullable String memberName,
    @Nullable String email,
    @Nullable String phone,
    @Nullable OffsetDateTime emailVerifiedAt,
    @Nullable OffsetDateTime unlinkedAt) {}
