package dev.mlaa.reporting.docs.domain;

import java.time.OffsetDateTime;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 한 종류의 기록 한 건(지금 판) — 종류 고유 계산 없이 칸만으로 그리는 양식의 줄.
 *
 * @param id 기록
 * @param kind 종류
 * @param no 번호
 * @param version 지금 버전
 * @param approved 지금 판이 승인본인가
 * @param title 제목
 * @param fieldValues 값 묶음(JSON 글)
 * @param at 지금 판을 넣은 때
 * @param description 지금 판의 설명(없으면 null)
 */
public record RecordLine(
    UUID id,
    String kind,
    String no,
    int version,
    boolean approved,
    @Nullable String title,
    String fieldValues,
    OffsetDateTime at,
    @Nullable String description) {}
