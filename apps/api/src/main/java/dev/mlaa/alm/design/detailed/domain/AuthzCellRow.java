package dev.mlaa.alm.design.detailed.domain;

import org.jspecify.annotations.Nullable;

/** 권한 설계의 셀 줄 — 역할 「*」은 모든 역할 */
public record AuthzCellRow(
    String actionId,
    String roleId,
    String value,
    @Nullable String rule,
    @Nullable String reason,
    @Nullable String basis) {}
