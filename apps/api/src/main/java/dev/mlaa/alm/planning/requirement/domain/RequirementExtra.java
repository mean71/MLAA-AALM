package dev.mlaa.alm.planning.requirement.domain;

import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 요구 목록 한 줄의 계산 재료(저장하지 않는 값).
 *
 * @param id 요구
 * @param parentId 지금 상위 요구(없으면 빔)
 * @param moscow 그 판의 수용 기준 줄 가운데 가장 높은 중요도(대상 줄이 없으면 빔)
 */
public record RequirementExtra(UUID id, @Nullable UUID parentId, @Nullable String moscow) {}
