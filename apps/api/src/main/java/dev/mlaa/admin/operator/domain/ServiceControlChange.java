package dev.mlaa.admin.operator.domain;

import java.time.OffsetDateTime;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 운영 제어를 바꾼 결과 — 함수가 한 처리로 남긴 사건.
 *
 * @param eventId 운영 제어 바꿈 사건
 * @param approvalEventId 열림으로 바꿨을 때 같은 처리로 남긴 공개 승인 기록 — 그 밖에는 없음
 * @param at 바꾼 때
 */
public record ServiceControlChange(
    UUID eventId, @Nullable UUID approvalEventId, OffsetDateTime at) {}
