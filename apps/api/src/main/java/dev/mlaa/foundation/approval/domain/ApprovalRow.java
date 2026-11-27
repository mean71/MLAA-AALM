package dev.mlaa.foundation.approval.domain;

import java.time.OffsetDateTime;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 승인 기록 한 줄.
 *
 * @param id 승인
 * @param targetVersion 승인한 버전
 * @param self 자기 승인인가
 * @param actionId 판정한 행위
 * @param basisGrantId 근거 할당
 * @param at 승인한 때
 * @param accountId 승인한 계정
 */
public record ApprovalRow(
    UUID id,
    int targetVersion,
    boolean self,
    String actionId,
    @Nullable UUID basisGrantId,
    OffsetDateTime at,
    UUID accountId) {}
