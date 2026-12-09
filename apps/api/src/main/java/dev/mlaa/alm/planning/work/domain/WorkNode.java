package dev.mlaa.alm.planning.work.domain;

import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 계층 검사에 쓰는 작업 하나 — 지금 버전의 계층 단계와 상위.
 *
 * @param level 계층 단계
 * @param parentId 상위 작업(맨 위면 null)
 */
public record WorkNode(UUID id, @Nullable String level, @Nullable UUID parentId) {}
