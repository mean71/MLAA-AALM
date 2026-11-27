package dev.mlaa.foundation.permission.domain;

import java.util.UUID;

/**
 * 역할 한 줄과, 주는 계정 쪽에서 본 값.
 *
 * @param id 역할
 * @param name 이름
 * @param version 지금 버전
 * @param roleClass 갈래
 * @param outsideLimit 주는 계정의 위임 상한 밖인 행위 수
 */
public record RoleRow(UUID id, String name, int version, String roleClass, int outsideLimit) {}
