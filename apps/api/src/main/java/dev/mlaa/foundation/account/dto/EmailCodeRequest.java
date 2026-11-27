package dev.mlaa.foundation.account.dto;

import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.jspecify.annotations.Nullable;

/**
 * 인증번호 보내기 요청.
 *
 * @param purpose 용도(가입 · 활성화 · 복구 신청 · 주소 바꾸기)
 * @param email 보낼 주소(용도 가입)
 * @param invitationCode 가입 초대 코드(가입 문이 초대만일 때)
 * @param activationCode 활성화 코드(용도 활성화)
 */
public record EmailCodeRequest(
    @NotBlank String purpose,
    @Nullable @Email @Size(max = 254) String email,
    @JsonProperty("invitation_code") @Nullable @Size(max = 200) String invitationCode,
    @JsonProperty("activation_code") @Nullable @Size(max = 200) String activationCode) {}
