package dev.mlaa.foundation.account.domain;

import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 할당하려는 역할의 지금 모습.
 *
 * @param id 역할
 * @param version 지금 버전
 * @param roleClass 역할의 갈래
 * @param scope 역할의 범위 종류 — 허용 행위의 범위가 하나면 그 범위, 허용 행위가 없으면 조직, 섞였으면 없음
 */
public record RoleRef(UUID id, int version, String roleClass, @Nullable String scope) {}
