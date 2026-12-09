package dev.mlaa.alm.design.detailed.domain;

import org.jspecify.annotations.Nullable;

/** 권한 설계의 행위 줄 */
public record AuthzActionRow(
    String actionId,
    String name,
    boolean humanOnly,
    String agent,
    @Nullable String agentRule,
    @Nullable String basis) {}
