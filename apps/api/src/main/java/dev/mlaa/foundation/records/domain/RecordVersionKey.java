package dev.mlaa.foundation.records.domain;

import java.util.UUID;

/**
 * 기록 버전 하나를 가리키는 열쇠.
 *
 * @param recordId 기록
 * @param version 버전
 */
public record RecordVersionKey(UUID recordId, int version) {}
