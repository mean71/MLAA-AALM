package dev.mlaa.admin.operator.domain;

/**
 * 처리 상태 하나의 문의 수.
 *
 * @param status 처리 상태
 * @param total 그 상태의 문의 수
 */
public record ProblemReportCount(String status, long total) {}
