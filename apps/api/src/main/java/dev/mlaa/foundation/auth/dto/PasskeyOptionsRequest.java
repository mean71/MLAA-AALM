package dev.mlaa.foundation.auth.dto;

import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * 패스키 등록 시작 요청.
 *
 * @param activationCode 등록 코드 원문(가입 응답의 등록 코드 · 발급자가 전한 활성화 코드)
 */
public record PasskeyOptionsRequest(
    @JsonProperty("activation_code") @NotBlank @Size(max = 200) String activationCode) {}
