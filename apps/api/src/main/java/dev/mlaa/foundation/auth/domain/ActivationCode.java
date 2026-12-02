package dev.mlaa.foundation.auth.domain;

import java.time.OffsetDateTime;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 패스키 등록에 한 번 쓰는 코드(가입 응답의 등록 코드 · 발급자가 전한 활성화 코드).
 *
 * @param id 코드 기록
 * @param organizationId 조직
 * @param linkId 이 코드로 패스키를 등록할 계정 연결
 * @param expiresAt 기한
 * @param usedAt 쓴 때
 * @param revokedAt 철회한 때
 * @param origin 출처
 */
public record ActivationCode(
    UUID id,
    UUID organizationId,
    UUID linkId,
    OffsetDateTime expiresAt,
    @Nullable OffsetDateTime usedAt,
    @Nullable OffsetDateTime revokedAt,
    String origin) {}
