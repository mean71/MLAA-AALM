package dev.mlaa.alm.planning.work.domain;

import java.util.UUID;

/**
 * 작업 하나의 앞 작업(끊지 않은 의존) — 작업 목록의 선행 열.
 *
 * @param workId 뒤 작업
 * @param beforeId 앞 작업
 * @param wbsNo 앞 작업의 WBS 번호(계층 번호 — 계산)
 * @param kind 의존 종류
 */
public record PredecessorRow(UUID workId, UUID beforeId, String wbsNo, String kind) {}
