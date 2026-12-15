package dev.mlaa.admin.operator.domain;

import java.time.OffsetDateTime;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 접수 목록의 문의 한 줄 — 보낸 글 · 버전 정보 · 보낸 사람의 표시 이름. 조직의 것은 없다.
 *
 * @param id 보고 ID
 * @param kind 종류
 * @param title 제목
 * @param body 내용(보낸 전송본 그대로)
 * @param serviceVersion 서비스 버전
 * @param webVersion 화면 버전
 * @param browser 브라우저
 * @param region 지역
 * @param status 처리 상태
 * @param at 작성 시각
 * @param reporterName 보낸 사람의 표시 이름
 */
public record ProblemReportRow(
    UUID id,
    String kind,
    @Nullable String title,
    @Nullable String body,
    String serviceVersion,
    @Nullable String webVersion,
    @Nullable String browser,
    @Nullable String region,
    String status,
    OffsetDateTime at,
    @Nullable String reporterName) {}
