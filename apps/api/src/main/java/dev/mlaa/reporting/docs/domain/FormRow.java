package dev.mlaa.reporting.docs.domain;

import java.util.Map;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 양식의 줄 하나 — 기록 한 건의 지금 판과 열쇠마다 값.
 *
 * @param id 기록
 * @param kind 종류
 * @param no 번호
 * @param version 지금 버전
 * @param approved 지금 판이 승인본인가
 * @param groupId 묶음 기록(묶는 기준의 칸 값 — 없으면 null)
 * @param cells 열쇠 → 값(없으면 null)
 */
public record FormRow(
    UUID id,
    String kind,
    String no,
    int version,
    boolean approved,
    @Nullable UUID groupId,
    Map<String, @Nullable String> cells) {}
