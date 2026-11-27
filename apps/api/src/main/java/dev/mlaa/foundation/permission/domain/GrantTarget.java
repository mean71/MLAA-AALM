package dev.mlaa.foundation.permission.domain;

import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 역할 할당 한 줄(목록 · 회수 대상).
 *
 * @param id 할당
 * @param subjectId 받은 계정
 * @param roleId 역할
 * @param roleVersion 할당 때의 역할 버전
 * @param scopeKind 범위
 * @param projectId 프로젝트 범위일 때
 * @param byId 준 계정
 * @param basisKind 근거의 갈래
 * @param roleClass 역할의 갈래
 * @param revoked 회수됐는가
 */
public record GrantTarget(
    UUID id,
    UUID subjectId,
    UUID roleId,
    int roleVersion,
    String scopeKind,
    @Nullable UUID projectId,
    @Nullable UUID byId,
    String basisKind,
    String roleClass,
    boolean revoked) {}
