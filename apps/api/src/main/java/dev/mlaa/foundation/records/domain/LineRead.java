package dev.mlaa.foundation.records.domain;

import java.util.UUID;

/**
 * 줄 표에서 읽은 줄 하나 — 표의 칸 전부를 JSON 글로.
 *
 * @param recordId 기록
 * @param version 버전
 * @param lineId 줄 ID
 * @param row 표의 줄(칸 이름 → 값의 JSON 글)
 */
public record LineRead(UUID recordId, int version, int lineId, String row) {}
