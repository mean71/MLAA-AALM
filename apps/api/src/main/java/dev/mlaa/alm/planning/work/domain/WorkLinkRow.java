package dev.mlaa.alm.planning.work.domain;

import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 작업에 이어진 요구 하나(요구–WBS 연결).
 *
 * @param workId 작업
 * @param requirementId 요구
 * @param no 요구 번호
 * @param version 이을 때 본 요구의 버전
 * @param title 요구의 지금 제목
 */
public record WorkLinkRow(
    UUID workId, UUID requirementId, String no, int version, @Nullable String title) {}
