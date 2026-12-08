package dev.mlaa.alm.design.architecture.domain;

import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 아키텍처 기록과 다른 종류 기록(결정 · 요구 · 위험 · 기술 부채) 사이의 끊기지 않은 추적 링크 하나 — 방향은 묻지 않는다.
 *
 * @param archId 아키텍처 쪽 기록
 * @param otherId 상대 기록
 * @param otherKind 상대 종류
 * @param otherNo 상대 번호
 * @param otherTitle 상대 제목(지금 판)
 * @param otherFieldValues 상대의 값 묶음(JSON 글)
 * @param otherApproved 상대의 지금 판이 승인본인가
 */
public record ArchitectureLinkRow(
    UUID archId,
    UUID otherId,
    String otherKind,
    String otherNo,
    @Nullable String otherTitle,
    String otherFieldValues,
    boolean otherApproved) {}
