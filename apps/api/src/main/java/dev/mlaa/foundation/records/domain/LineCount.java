package dev.mlaa.foundation.records.domain;

import java.util.UUID;

/**
 * 한 기록 버전의 줄 수.
 *
 * @param recordId 기록
 * @param version 버전
 * @param count 줄 수
 */
public record LineCount(UUID recordId, int version, int count) {}
