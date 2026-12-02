package dev.mlaa.foundation.records.domain;

/**
 * 요청 기록 한 줄 — 같은 주체 · 요청 ID의 처음 결과.
 *
 * @param operationId 처음 요청의 연산 ID
 * @param digestHex 처음 요청 내용의 지문(16진 글)
 * @param status 처음 결과의 상태 코드
 * @param result 처음 결과 요지(JSON)
 */
public record RequestLogRow(String operationId, String digestHex, int status, String result) {}
