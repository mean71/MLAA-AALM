package dev.mlaa.reporting.dashboard.domain;

import java.util.UUID;

/**
 * 프로젝트의 열린 일 한 종류의 수.
 *
 * @param projectId 프로젝트
 * @param kind 종류(변경 요청 · 재확인 대상 · 결정 제안)
 * @param total 열린 전체 수
 * @param mine 그 가운데 내가 처리할 수 있는 수
 */
public record OpenCountRow(UUID projectId, String kind, int total, int mine) {}
