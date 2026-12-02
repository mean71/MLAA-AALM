package dev.mlaa.foundation.changerequest.domain;

import org.jspecify.annotations.Nullable;

/**
 * 재확인 대상의 상태 하나와 그 수.
 *
 * @param close 해결 유형 — 열린 것은 빔
 * @param count 그 상태의 수
 */
public record RecheckStateCount(@Nullable String close, int count) {}
