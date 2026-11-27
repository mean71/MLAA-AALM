package dev.mlaa.foundation.auth.dto;

import com.fasterxml.jackson.annotation.JsonProperty;
import java.time.OffsetDateTime;
import java.util.UUID;

/**
 * 로그인 결과 — 세션 값은 쿠키로만 나간다.
 *
 * @param accountId 계정
 * @param accountKind 계정 종류
 * @param accountDisplay 화면에 보일 이름
 * @param organizationId 조직
 * @param expiresAt 세션의 기한
 * @param idleExpiresAt 쓰지 않으면 끝나는 때
 */
public record SessionResponse(
    @JsonProperty("account_id") UUID accountId,
    @JsonProperty("account_kind") String accountKind,
    @JsonProperty("account_display") String accountDisplay,
    @JsonProperty("organization_id") UUID organizationId,
    @JsonProperty("expires_at") OffsetDateTime expiresAt,
    @JsonProperty("idle_expires_at") OffsetDateTime idleExpiresAt) {}
