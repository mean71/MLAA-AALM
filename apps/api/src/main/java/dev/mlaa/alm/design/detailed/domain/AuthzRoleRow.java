package dev.mlaa.alm.design.detailed.domain;

import org.jspecify.annotations.Nullable;

/** 권한 설계의 역할 줄 */
public record AuthzRoleRow(
    String roleId,
    String name,
    @Nullable String scope,
    @Nullable String holder,
    @Nullable String duty) {}
