package dev.mlaa.foundation.auth.domain;

import java.time.OffsetDateTime;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 자격 한 줄과 그 연결 · 동의의 지금 상태(조직 맥락에서 읽음).
 *
 * @param consentLinkId 동의 때의 계정 연결
 * @param consentAt 동의한 때 — 최대 기간의 시작
 */
public record AgentGrant(
    UUID id,
    UUID connectionId,
    UUID clientId,
    UUID projectId,
    boolean writeAllowed,
    @Nullable OffsetDateTime revokedAt,
    UUID consentApprovalId,
    UUID consentLinkId,
    OffsetDateTime consentAt,
    String audience,
    @Nullable String codeChallenge,
    @Nullable String redirectUri,
    @Nullable OffsetDateTime codeExpiresAt,
    @Nullable OffsetDateTime codeUsedAt,
    @Nullable OffsetDateTime refreshExpiresAt,
    @Nullable OffsetDateTime rotatedAt,
    @Nullable OffsetDateTime organizationSuspendedAt,
    @Nullable OffsetDateTime organizationClosedAt) {}
