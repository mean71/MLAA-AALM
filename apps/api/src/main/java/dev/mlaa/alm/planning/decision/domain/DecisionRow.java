package dev.mlaa.alm.planning.decision.domain;

import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 결정 목록의 한 줄 — 결정의 지금 판과 계산 값.
 *
 * @param id 기록
 * @param no 결정 번호
 * @param version 지금 버전
 * @param approvedVersion 승인본 버전(없으면 null)
 * @param title 제목
 * @param fieldValues 값 묶음(JSON 글)
 * @param status 보이는 상태 — 반려 · 폐기는 저장 값, 지금 판이 승인본이면 승인, 그 밖은 제안
 * @param superseded 대체 표시(일부 대체 · 전부 대체, 없으면 null)
 * @param replaces 이 결정이 대체한 결정(JSON 배열 글)
 * @param replacedBy 이 결정을 대체한 결정(JSON 배열 글)
 * @param requirements 이 결정에서 이어진 요구(JSON 배열 글)
 */
public record DecisionRow(
    UUID id,
    String no,
    int version,
    @Nullable Integer approvedVersion,
    @Nullable String title,
    String fieldValues,
    String status,
    @Nullable String superseded,
    String replaces,
    String replacedBy,
    String requirements) {}
