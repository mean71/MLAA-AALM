package dev.mlaa.alm.planning.work.domain;

import java.time.OffsetDateTime;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 저장된 의존 줄(끊기 전 확인용).
 *
 * @param afterId 뒤 작업
 * @param beforeId 앞 작업
 * @param endedAt 끊은 시각(걸려 있으면 null)
 */
public record DependencyEdge(
    UUID id, UUID afterId, UUID beforeId, @Nullable OffsetDateTime endedAt) {}
