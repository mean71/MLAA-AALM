package dev.mlaa.foundation.approval.domain;

import java.time.OffsetDateTime;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 승인 도전값 한 줄 — 승인 화면을 열 때 대상 버전과 묶어 둔 것.
 *
 * @param targetId 대상 기록
 * @param targetVersion 대상 버전
 * @param usedAt 쓴 때
 * @param issuedAt 만든 때
 * @param requesterId 요청한 계정
 * @param projectId 범위(프로젝트)
 * @param targetKind 대상 종류
 * @param digest 요청 내용 지문
 * @param requestId 이 도전값을 연 결재 요청(바로 승인이면 빔)
 */
public record ChallengeRow(
    @Nullable UUID targetId,
    int targetVersion,
    @Nullable OffsetDateTime usedAt,
    OffsetDateTime issuedAt,
    UUID requesterId,
    UUID projectId,
    String targetKind,
    @Nullable String digest,
    @Nullable UUID requestId) {}
