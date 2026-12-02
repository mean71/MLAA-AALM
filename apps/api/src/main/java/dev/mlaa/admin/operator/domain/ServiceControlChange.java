package dev.mlaa.admin.operator.domain;

import java.time.OffsetDateTime;
import java.util.UUID;

/**
 * 운영 제어를 바꾼 결과 — 함수가 한 처리로 남긴 사건.
 *
 * @param eventId 운영 제어 바꿈 사건
 * @param at 바꾼 때
 */
public record ServiceControlChange(UUID eventId, OffsetDateTime at) {}
