package dev.mlaa.foundation.permission.domain;

import java.time.OffsetDateTime;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 팀 한 줄.
 *
 * @param id 팀
 * @param name 팀 이름
 * @param parentId 상위 팀
 * @param archivedAt 보관 시각
 */
public record TeamRow(
    UUID id, String name, @Nullable UUID parentId, @Nullable OffsetDateTime archivedAt) {}
