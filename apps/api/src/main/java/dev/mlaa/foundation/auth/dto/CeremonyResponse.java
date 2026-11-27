package dev.mlaa.foundation.auth.dto;

import com.fasterxml.jackson.annotation.JsonProperty;
import java.time.Instant;
import tools.jackson.databind.JsonNode;

/**
 * 패스키 의식의 시작 — 브라우저에 넘길 선택지.
 *
 * @param ceremonyId 의식 번호 — 끝낼 때 같은 값을 낸다(한 번만)
 * @param expiresAt 기한
 * @param publicKey 브라우저의 패스키 호출에 그대로 넘기는 선택지
 */
public record CeremonyResponse(
    @JsonProperty("ceremony_id") String ceremonyId,
    @JsonProperty("expires_at") Instant expiresAt,
    @JsonProperty("public_key") JsonNode publicKey) {}
