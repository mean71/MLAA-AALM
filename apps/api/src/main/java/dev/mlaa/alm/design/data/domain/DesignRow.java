package dev.mlaa.alm.design.data.domain;

import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 데이터 설계 기록 한 줄 — 지금 버전과 계산 값.
 *
 * @param id 기록
 * @param no 번호
 * @param version 지금 버전
 * @param approvedVersion 승인본 버전(없으면 null)
 * @param title 제목
 * @param fieldValues 값 묶음(JSON 글)
 * @param description 설명(없으면 null)
 * @param columnCount 컬럼 수(테이블 목록만 — 그 밖은 null)
 * @param reqCount 이어진 요구 수(테이블 목록만 — 그 밖은 null)
 */
public record DesignRow(
    UUID id,
    String no,
    int version,
    @Nullable Integer approvedVersion,
    @Nullable String title,
    String fieldValues,
    @Nullable String description,
    @Nullable Integer columnCount,
    @Nullable Integer reqCount) {}
