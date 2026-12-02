package dev.mlaa.foundation.records.domain;

import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 수용 기준 줄 하나(요구 버전에 딸린 줄).
 *
 * @param recordId 기록
 * @param version 버전
 * @param lineId 줄 ID — 순서를 바꾸거나 표시 번호를 다시 매겨도 그대로다
 * @param text 내용
 * @param lineNo 표시 번호(사람이 읽는 번호 — 한 버전 안에서만 겹치지 않는다)
 * @param lineKind 줄의 갈래
 * @param release 릴리스
 * @param moscow 등급
 * @param cleanup 정리 상태
 * @param releaseReason 릴리스 배정 이유
 * @param moscowReason 등급 판단 이유
 * @param verifyMethods 검증 방법(쉼표로 이은 글)
 */
public record CriterionLine(
    UUID recordId,
    int version,
    int lineId,
    String text,
    String lineNo,
    String lineKind,
    String release,
    String moscow,
    String cleanup,
    @Nullable String releaseReason,
    @Nullable String moscowReason,
    @Nullable String verifyMethods) {}
