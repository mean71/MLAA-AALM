package dev.mlaa.foundation.audit.domain;

import java.util.UUID;

/** 역할 할당이 가리키는 역할의 버전별 이름 */
public record GrantRoleName(UUID grantId, int version, String name) {}
