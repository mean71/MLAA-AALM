package dev.mlaa.foundation.account.domain;

import java.util.UUID;

/**
 * 활성화 코드가 가리키는 사람.
 *
 * @param organizationId 조직
 * @param memberId 구성원
 * @param usable 쓸 수 있는 코드인가(기한 안 · 쓰지 않음 · 철회 안 됨)
 */
public record ActivationTarget(UUID organizationId, UUID memberId, boolean usable) {}
