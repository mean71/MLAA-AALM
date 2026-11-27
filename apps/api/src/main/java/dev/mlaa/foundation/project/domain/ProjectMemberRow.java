package dev.mlaa.foundation.project.domain;

import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 프로젝트를 볼 수 있는 계정 한 줄.
 *
 * @param id 계정
 * @param kind 계정 종류
 * @param memberName 구성원 이름
 * @param memberId 구성원
 * @param roleId 그 프로젝트에 통하는 역할
 * @param projectId 프로젝트 범위의 할당이면 그 프로젝트
 */
public record ProjectMemberRow(
    UUID id,
    String kind,
    @Nullable String memberName,
    @Nullable UUID memberId,
    UUID roleId,
    @Nullable UUID projectId) {}
