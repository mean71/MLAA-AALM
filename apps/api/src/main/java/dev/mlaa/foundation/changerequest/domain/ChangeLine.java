package dev.mlaa.foundation.changerequest.domain;

import java.util.UUID;

/**
 * 바뀌는 칸 하나.
 *
 * @param changeRequestId 변경 요청
 * @param targetId 대상 기록
 * @param seenVersion 제안이 본 버전
 * @param field 칸 경로(글 — 줄의 칸이면 「배열#줄 ID#속성」)
 * @param newValue 새 값(JSON 글)
 */
public record ChangeLine(
    UUID changeRequestId, UUID targetId, int seenVersion, String field, String newValue) {}
