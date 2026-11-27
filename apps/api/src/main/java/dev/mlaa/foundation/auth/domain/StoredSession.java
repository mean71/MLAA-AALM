package dev.mlaa.foundation.auth.domain;

import java.time.OffsetDateTime;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 로그인 세션 한 줄.
 *
 * @param id 세션
 * @param organizationId 조직
 * @param linkId 계정 연결
 * @param startedAt 시작한 때
 * @param lastSeenAt 마지막으로 쓴 때
 * @param revokedAt 끝낸 때
 */
public record StoredSession(
    UUID id,
    UUID organizationId,
    UUID linkId,
    OffsetDateTime startedAt,
    OffsetDateTime lastSeenAt,
    @Nullable OffsetDateTime revokedAt) {}
