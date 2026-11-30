package dev.mlaa.foundation.account.domain;

import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 계정이 지금 할 수 있는 행위 하나와 그 범위.
 *
 * @param actionId 행위
 * @param scopeKind 조직 · 프로젝트
 * @param projectId 프로젝트 범위일 때
 */
public record EffectiveActionRow(String actionId, String scopeKind, @Nullable UUID projectId) {}
