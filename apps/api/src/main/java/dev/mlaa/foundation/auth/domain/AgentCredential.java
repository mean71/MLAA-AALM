package dev.mlaa.foundation.auth.domain;

import java.time.OffsetDateTime;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 접근 토큰이 가리키는 자격과 그 연결의 지금 상태.
 *
 * @param connectionId 연결
 * @param projectId 연결의 프로젝트
 * @param writeAllowed 쓰기 범위
 * @param revokedAt 연결을 끊은 때
 * @param linkId 동의 때의 계정 연결
 * @param audience 자격의 대상 주소
 * @param expiresAt 접근 토큰 기한
 * @param organizationSuspendedAt 조직을 멈춘 때
 * @param organizationClosedAt 조직을 닫은 때
 */
public record AgentCredential(
    UUID connectionId,
    UUID projectId,
    boolean writeAllowed,
    @Nullable OffsetDateTime revokedAt,
    UUID linkId,
    String audience,
    OffsetDateTime expiresAt,
    @Nullable OffsetDateTime organizationSuspendedAt,
    @Nullable OffsetDateTime organizationClosedAt) {}
