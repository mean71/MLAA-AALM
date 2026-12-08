package dev.mlaa.foundation.permission.domain;

import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 계정 직접 허용 한 줄.
 *
 * @param id 직접 허용
 * @param subjectId 받는 계정
 * @param actionId 켠 행위
 * @param scopeKind 조직 · 프로젝트
 * @param projectId 프로젝트 범위일 때
 * @param revoked 껐는가
 */
public record DirectGrantRow(
    UUID id,
    UUID subjectId,
    String actionId,
    String scopeKind,
    @Nullable UUID projectId,
    boolean revoked) {}
