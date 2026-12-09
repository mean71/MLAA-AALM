package dev.mlaa.reporting.dashboard.domain;

import java.time.OffsetDateTime;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 내가 처리할 일 한 줄.
 *
 * @param kind 종류
 * @param projectId 프로젝트
 * @param projectName 프로젝트 이름
 * @param refId 그 일의 ID(변경 요청 · 재확인 대상 · 결정)
 * @param title 제목
 * @param at 생긴 때
 */
public record PendingRow(
    String kind,
    UUID projectId,
    String projectName,
    UUID refId,
    @Nullable String title,
    OffsetDateTime at) {}
