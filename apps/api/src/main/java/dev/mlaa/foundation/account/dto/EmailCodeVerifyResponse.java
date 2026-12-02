package dev.mlaa.foundation.account.dto;

import com.fasterxml.jackson.annotation.JsonProperty;
import java.util.List;
import java.util.UUID;

/**
 * 맞힌 인증번호 기록.
 *
 * @param emailCodeIds 맞힌 기록의 ID — 가입이 이 값을 함께 낸다
 */
public record EmailCodeVerifyResponse(@JsonProperty("email_code_ids") List<UUID> emailCodeIds) {}
