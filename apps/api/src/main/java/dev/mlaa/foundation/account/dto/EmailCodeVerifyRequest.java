package dev.mlaa.foundation.account.dto;

import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import org.jspecify.annotations.Nullable;

/**
 * 인증번호 확인 요청.
 *
 * @param flowToken 번호를 받을 때 받은 흐름 값
 * @param code 메일로 받은 번호(숫자 여섯 자리)
 * @param activationCode 활성화 코드(용도 활성화)
 */
public record EmailCodeVerifyRequest(
    @JsonProperty("flow_token") @NotBlank @Size(max = 200) String flowToken,
    @NotBlank @Pattern(regexp = "[0-9]{6}") String code,
    @JsonProperty("activation_code") @Nullable @Size(max = 200) String activationCode) {}
