package dev.mlaa.alm.design.data.domain;

import java.util.UUID;

/**
 * 관계 버전의 줄 표에 적힌 컬럼 짝 한 줄(지금 버전).
 *
 * @param relationId 관계
 * @param order 차례(0부터)
 * @param parentColumn 부모 쪽 컬럼
 * @param childColumn 자식 쪽 컬럼
 */
public record StoredPair(UUID relationId, int order, UUID parentColumn, UUID childColumn) {}
