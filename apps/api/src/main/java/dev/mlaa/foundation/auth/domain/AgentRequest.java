package dev.mlaa.foundation.auth.domain;

import java.time.OffsetDateTime;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** 동의 전 인가 요청 한 줄 */
public record AgentRequest(
    UUID id,
    UUID clientId,
    String clientName,
    @Nullable UUID accountId,
    String redirectUri,
    String scope,
    String resource,
    @Nullable String state,
    String codeChallenge,
    OffsetDateTime expiresAt) {}
