package dev.mlaa.reporting.dashboard.domain;

/**
 * 내가 처리할 일의 묵은 기간 한 칸의 수.
 *
 * @param bucket 기간(오늘 · 1~3일 · 4~7일 · 7일 넘음)
 * @param n 수
 */
public record AgeRow(String bucket, int n) {}
