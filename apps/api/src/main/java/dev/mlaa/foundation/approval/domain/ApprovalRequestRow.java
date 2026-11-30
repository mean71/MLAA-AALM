package dev.mlaa.foundation.approval.domain;

import java.time.OffsetDateTime;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 결재 요청 한 줄과 상태 계산의 재료 — 상태는 저장하지 않는다.
 *
 * @param id 결재 요청
 * @param projectId 요청의 프로젝트
 * @param targetId 승인받을 기록
 * @param targetKind 대상 기록 종류
 * @param targetNo 대상 기록 번호
 * @param targetTitle 대상의 그 버전 제목
 * @param targetVersion 승인받을 버전
 * @param requesterId 요청한 계정
 * @param at 요청 시각
 * @param closed 그 버전이 승인됐는가(판 승인됨)
 * @param directApprovalId 그 버전의 직접 승인(다른 길로 승인된 판이면 빔)
 * @param latestVersion 대상의 지금 버전
 */
public record ApprovalRequestRow(
    UUID id,
    UUID projectId,
    UUID targetId,
    String targetKind,
    String targetNo,
    @Nullable String targetTitle,
    int targetVersion,
    UUID requesterId,
    OffsetDateTime at,
    boolean closed,
    @Nullable UUID directApprovalId,
    int latestVersion) {}
