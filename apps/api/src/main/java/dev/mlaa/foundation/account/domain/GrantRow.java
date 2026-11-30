package dev.mlaa.foundation.account.domain;

import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 역할 할당 한 줄(계정 화면에 보이는 것).
 *
 * @param id 할당
 * @param accountId 받은 계정
 * @param roleId 역할
 * @param roleName 역할 이름
 * @param scopeKind 범위
 * @param projectId 프로젝트 범위일 때
 * @param revoked 회수됐는가
 * @param samePerson 같은 사람 표지
 * @param basisGrantId 근거 할당
 */
public record GrantRow(
    UUID id,
    UUID accountId,
    UUID roleId,
    @Nullable String roleName,
    String scopeKind,
    @Nullable UUID projectId,
    boolean revoked,
    boolean samePerson,
    @Nullable UUID basisGrantId) {}
