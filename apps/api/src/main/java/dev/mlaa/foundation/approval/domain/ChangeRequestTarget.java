package dev.mlaa.foundation.approval.domain;

import java.util.UUID;

/**
 * 승인하려는 변경 요청의 지금 모습.
 *
 * @param id 변경 요청
 * @param projectId 프로젝트
 * @param requesterId 올린 계정
 * @param open 아직 열려 있는가(반영도 반려도 안 됨)
 */
public record ChangeRequestTarget(UUID id, UUID projectId, UUID requesterId, boolean open) {}
