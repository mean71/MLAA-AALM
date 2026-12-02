package dev.mlaa.foundation.auth.dto;

import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import tools.jackson.databind.JsonNode;

/**
 * 로그인 끝 요청.
 *
 * @param ceremonyId 시작 때 받은 의식 번호
 * @param credential 브라우저가 만든 확인 결과 그대로
 */
public record SessionCreateRequest(
    @JsonProperty("ceremony_id") @NotBlank @Size(max = 200) String ceremonyId,
    @NotNull JsonNode credential) {}
