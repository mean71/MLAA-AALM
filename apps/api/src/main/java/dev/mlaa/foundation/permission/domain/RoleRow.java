package dev.mlaa.foundation.permission.domain;

import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 역할 한 줄과, 주는 계정 쪽에서 본 값.
 *
 * @param id 역할
 * @param name 이름
 * @param version 지금 버전
 * @param roleClass 갈래
 * @param outsideLimit 주는 계정의 위임 상한 밖인 행위 수
 * @param scope 이 역할의 허용 행위가 통하는 범위(조직 · 프로젝트 · 서비스)
 * @param productRole 제품 기본 역할인가
 */
public record RoleRow(
    UUID id,
    String name,
    int version,
    String roleClass,
    int outsideLimit,
    @Nullable String scope,
    boolean productRole) {}
