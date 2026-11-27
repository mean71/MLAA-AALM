package dev.mlaa.foundation.approval.domain;

import java.util.UUID;

/**
 * 승인하려는 기록의 지금 모습.
 *
 * @param recordId 기록
 * @param projectId 프로젝트
 * @param kind 종류
 * @param latestVersion 지금 버전
 * @param approved 지금 버전이 이미 승인됐는가
 * @param authorId 지금 버전을 쓴 계정
 * @param approvable 승인 대상인 종류인가
 * @param trashed 휴지통에 있는가
 */
public record ApprovalTarget(
    UUID recordId,
    UUID projectId,
    String kind,
    int latestVersion,
    boolean approved,
    UUID authorId,
    boolean approvable,
    boolean trashed) {}
