package dev.mlaa.foundation.account.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import org.jspecify.annotations.Nullable;

/**
 * 가입 문의 지금 상태.
 *
 * @param gate 열림 · 초대만 · 닫힘
 * @param notice 가입 화면에 보일 안내(없으면 싣지 않는다)
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record SignupGateResponse(String gate, @Nullable String notice) {}
