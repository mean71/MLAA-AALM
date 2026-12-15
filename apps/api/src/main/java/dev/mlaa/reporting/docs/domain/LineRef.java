package dev.mlaa.reporting.docs.domain;

import java.util.UUID;

/**
 * 기록의 지금 판에 딸린 줄 하나가 가리키는 기록 — 색인 · 테이블 제약의 컬럼 줄처럼 차례가 있는 줄.
 *
 * @param recordId 줄을 가진 기록
 * @param ref 줄이 가리키는 기록(컬럼)
 */
public record LineRef(UUID recordId, UUID ref) {}
