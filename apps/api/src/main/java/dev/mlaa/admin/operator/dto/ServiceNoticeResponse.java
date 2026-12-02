package dev.mlaa.admin.operator.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonProperty;
import org.jspecify.annotations.Nullable;

/**
 * 공개 페이지의 운영 고지 값 — 값이 비면 그 칸을 싣지 않는다.
 *
 * @param operator 운영 주체
 * @param contactEmail 문의 주소
 * @param scope 제공 범위
 * @param period 운영 기간
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record ServiceNoticeResponse(
    @Nullable String operator,
    @JsonProperty("contact_email") @Nullable String contactEmail,
    @Nullable String scope,
    @Nullable String period) {}
