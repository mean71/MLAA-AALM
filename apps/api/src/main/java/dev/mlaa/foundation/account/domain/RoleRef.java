package dev.mlaa.foundation.account.domain;

import java.util.UUID;

/**
 * 할당하려는 역할의 지금 모습.
 *
 * @param id 역할
 * @param version 지금 버전
 * @param roleClass 역할의 갈래
 */
public record RoleRef(UUID id, int version, String roleClass) {}
