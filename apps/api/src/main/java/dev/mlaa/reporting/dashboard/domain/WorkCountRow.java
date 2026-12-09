package dev.mlaa.reporting.dashboard.domain;

import java.util.UUID;

/**
 * 프로젝트의 작업 상태 하나의 수.
 *
 * @param projectId 프로젝트
 * @param status 보이는 상태(작업 목록과 같은 식)
 * @param n 수
 */
public record WorkCountRow(UUID projectId, String status, int n) {}
