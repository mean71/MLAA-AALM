package dev.mlaa.reporting.docs.domain;

import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 기능 영역 하나의 추적표 요구 수.
 *
 * @param areaId 기능 영역(빔 = 기능 영역이 없는 요구)
 * @param count 요구 수
 */
public record TraceCount(@Nullable UUID areaId, int count) {}
