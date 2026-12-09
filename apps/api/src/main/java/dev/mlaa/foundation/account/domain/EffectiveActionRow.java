package dev.mlaa.foundation.account.domain;

import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 계정이 지금 할 수 있는 행위 하나와 그 범위, 그리고 그것이 온 곳 하나 — 같은 행위 · 범위가 여러 곳에서 오면 줄이 여럿이다.
 *
 * @param actionId 행위
 * @param scopeKind 조직 · 프로젝트
 * @param projectId 프로젝트 범위일 때
 * @param source 역할 · 직접
 * @param sourceId 그 역할 할당, 또는 그 직접 허용
 * @param roleId 역할(역할에서 왔을 때)
 * @param roleName 역할 이름(역할에서 왔을 때)
 */
public record EffectiveActionRow(
    String actionId,
    String scopeKind,
    @Nullable UUID projectId,
    String source,
    UUID sourceId,
    @Nullable UUID roleId,
    @Nullable String roleName) {}
