package dev.mlaa.alm.design.data.domain;

import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 컬럼을 가리키는 것 하나 — 살아 있는 추적 링크(사람이 이은 것 + 칸 참조).
 *
 * @param columnId 가리켜진 컬럼
 * @param fromId 가리키는 기록
 * @param fromKind 그 기록의 종류
 * @param fromNo 그 기록의 번호
 * @param fromTitle 그 기록의 제목
 * @param fromField 칸 참조면 그 칸
 * @param fromLineId 줄에서 가리키면 그 줄
 * @param toVersion 가리킬 때의 컬럼 버전
 */
public record ColumnReferrer(
    UUID columnId,
    UUID fromId,
    String fromKind,
    String fromNo,
    @Nullable String fromTitle,
    @Nullable String fromField,
    @Nullable Integer fromLineId,
    @Nullable Integer toVersion) {}
