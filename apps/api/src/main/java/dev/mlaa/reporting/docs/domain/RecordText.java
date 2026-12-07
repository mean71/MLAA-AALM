package dev.mlaa.reporting.docs.domain;

import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 기록 한 건의 지금 판 — 설명(글)까지 함께 읽는 양식의 줄.
 *
 * @param id 기록
 * @param kind 종류
 * @param no 번호
 * @param version 지금 버전
 * @param approved 지금 판이 승인본인가
 * @param title 제목
 * @param description 설명
 * @param fieldValues 값 묶음(JSON 글)
 */
public record RecordText(
    UUID id,
    String kind,
    String no,
    int version,
    boolean approved,
    @Nullable String title,
    @Nullable String description,
    String fieldValues) {}
