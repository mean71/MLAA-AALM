package dev.mlaa.foundation.changerequest.domain;

import java.time.OffsetDateTime;
import java.util.UUID;

/**
 * 반영에 쓰려는 승인의 지금 모습.
 *
 * @param targetKind 승인이 묶인 대상 종류
 * @param targetId 승인이 묶인 대상
 * @param accountId 승인한 계정
 * @param at 승인한 때
 * @param used 이미 쓰였는가
 */
public record UsableApproval(
    String targetKind, UUID targetId, UUID accountId, OffsetDateTime at, boolean used) {}
