package dev.mlaa.admin.operator.domain;

import java.time.OffsetDateTime;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 운영 제어 바꿈 사건 한 줄(마지막 바꿈 읽기 함수가 돌려준 것).
 *
 * @param id 사건
 * @param kind 사건 종류
 * @param at 시각
 * @param operatorId 처리한 서비스 관리자 계정 — 기본값 · 서버가 남긴 줄은 없음
 * @param control 운영 제어
 * @param previous 이전 값
 * @param value 새 값
 * @param reason 사유
 */
public record ServiceControlEvent(
    UUID id,
    String kind,
    OffsetDateTime at,
    @Nullable UUID operatorId,
    @Nullable String control,
    @Nullable String previous,
    @Nullable String value,
    @Nullable String reason) {}
