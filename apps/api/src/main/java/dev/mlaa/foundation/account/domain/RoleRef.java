package dev.mlaa.foundation.account.domain;

import java.util.UUID;

/**
 * 할당하려는 역할의 지금 모습.
 *
 * @param id 역할
 * @param version 지금 버전
 * @param roleClass 역할의 갈래
 * @param outsideLimit 주는 사람의 위임 상한 밖인 행위 수
 */
public record RoleRef(UUID id, int version, String roleClass, int outsideLimit) {}
