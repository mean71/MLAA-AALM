package dev.mlaa.foundation.records.domain;

import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 이 기록을 가리키는 기록 한 줄.
 *
 * @param fromId 가리키는 기록
 * @param kind 그 기록의 종류
 * @param no 그 기록의 번호
 * @param title 그 기록의 지금 제목
 * @param linkKind 추적 링크 종류(본문 인용이면 「본문 인용」)
 * @param field 인용이 든 칸
 * @param toVersion 추적 링크가 고정한 버전
 * @param toClause 추적 링크의 대상 조항
 * @param targetItem 인용 대상 줄
 * @param targetVersion 인용 대상 그때 버전
 * @param recheckTargetId 가리키는 기록에 이 기록이 원인인 재확인 대상이 있으면 그 기록
 * @param close 그 재확인 대상의 해결 유형(열려 있으면 빔)
 */
public record ReferrerRow(
    UUID fromId,
    String kind,
    String no,
    @Nullable String title,
    String linkKind,
    @Nullable String field,
    @Nullable Integer toVersion,
    @Nullable String toClause,
    @Nullable String targetItem,
    @Nullable Integer targetVersion,
    @Nullable UUID recheckTargetId,
    @Nullable String close) {}
