package dev.mlaa.foundation.auth.dto;

import com.fasterxml.jackson.annotation.JsonProperty;
import java.util.UUID;

/**
 * 등록된 패스키.
 *
 * @param authenticatorId 확인 수단
 * @param accountId 계정
 */
public record PasskeyRegisterResponse(
    @JsonProperty("authenticator_id") UUID authenticatorId,
    @JsonProperty("account_id") UUID accountId) {}
