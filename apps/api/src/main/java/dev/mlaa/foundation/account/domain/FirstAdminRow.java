package dev.mlaa.foundation.account.domain;

import java.time.OffsetDateTime;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 운영 조직의 서비스 관리자 계정과 지금 연결.
 *
 * @param accountId 서비스 관리자 계정
 * @param linkId 지금 연결
 * @param memberId 연결된 구성원
 * @param email 구성원 주소
 * @param codeExpiresAt 쓸 수 있는 코드의 가장 늦은 기한 — 없으면 null
 */
public record FirstAdminRow(
    UUID accountId,
    UUID linkId,
    UUID memberId,
    String email,
    @Nullable OffsetDateTime codeExpiresAt) {}
