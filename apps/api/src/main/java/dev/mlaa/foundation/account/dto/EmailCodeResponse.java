package dev.mlaa.foundation.account.dto;

import com.fasterxml.jackson.annotation.JsonProperty;
import java.time.OffsetDateTime;

/**
 * 인증번호를 보낸 뒤의 답 — 보내지 않았을 때도 같은 모양이다(주소 · 초대가 있는지 드러내지 않는다).
 *
 * @param flowToken 이 화면에만 주는 일회용 흐름 값 — 번호 확인과 가입이 같은 값을 내야 한다
 * @param expiresAt 번호의 기한
 * @param resendAfter 다시 받을 수 있는 때
 */
public record EmailCodeResponse(
    @JsonProperty("flow_token") String flowToken,
    @JsonProperty("expires_at") OffsetDateTime expiresAt,
    @JsonProperty("resend_after") OffsetDateTime resendAfter) {}
