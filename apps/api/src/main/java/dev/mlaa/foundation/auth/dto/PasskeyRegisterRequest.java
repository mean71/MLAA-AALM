package dev.mlaa.foundation.auth.dto;

import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.jspecify.annotations.Nullable;
import tools.jackson.databind.JsonNode;

/**
 * 패스키 등록 끝 요청.
 *
 * @param ceremonyId 시작 때 받은 의식 번호
 * @param activationCode 시작 때 낸 것과 같은 등록 코드
 * @param credential 브라우저가 만든 등록 결과 그대로
 * @param deviceLabel 사람이 붙인 이름
 */
public record PasskeyRegisterRequest(
    @JsonProperty("ceremony_id") @NotBlank @Size(max = 200) String ceremonyId,
    @JsonProperty("activation_code") @NotBlank @Size(max = 200) String activationCode,
    @NotNull JsonNode credential,
    @JsonProperty("device_label") @Nullable @Size(max = 200) String deviceLabel) {}
