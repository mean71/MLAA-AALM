package dev.mlaa.alm.design.architecture.domain;

import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 아키텍처 기록 한 건의 지금 판 — 요소 · 관계 · 품질 속성 시나리오 · 제약 · 정의서 절 글이 같은 꼴로 온다.
 *
 * @param id 기록
 * @param no 번호
 * @param version 지금 버전
 * @param approved 지금 판이 승인본인가
 * @param title 제목 · 이름
 * @param description 설명
 * @param fieldValues 값 묶음(JSON 글)
 */
public record ArchitectureRecordRow(
    UUID id,
    String no,
    int version,
    boolean approved,
    @Nullable String title,
    @Nullable String description,
    String fieldValues) {}
