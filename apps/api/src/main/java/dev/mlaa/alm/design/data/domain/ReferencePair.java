package dev.mlaa.alm.design.data.domain;

import java.util.UUID;

/**
 * 참조 컬럼에서 계산한 컬럼 짝 — 자식 컬럼의 참조 컬럼이 다른(또는 같은) 테이블의 컬럼을 가리키는 것.
 *
 * @param childTable 자식 컬럼의 테이블
 * @param parentTable 참조 컬럼의 테이블
 * @param parentColumn 참조 컬럼
 * @param childColumn 자식 컬럼
 */
public record ReferencePair(
    UUID childTable, UUID parentTable, UUID parentColumn, UUID childColumn) {}
