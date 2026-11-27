package dev.mlaa.reporting.docs.domain;

import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 기능 영역(요구사항 문서) 하나 — 정의서의 묶음.
 *
 * @param id 기능 영역
 * @param no 기록 번호
 * @param title 이름
 */
public record AreaLine(UUID id, String no, @Nullable String title) {}
