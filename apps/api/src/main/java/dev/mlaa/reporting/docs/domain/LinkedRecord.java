package dev.mlaa.reporting.docs.domain;

import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 아키텍처 기록에 끊기지 않은 추적 링크로 이어진 다른 종류 기록 하나(방향은 묻지 않음).
 *
 * @param archId 이어진 아키텍처 기록
 * @param id 상대 기록
 * @param kind 상대 종류
 * @param no 상대 번호
 * @param version 상대 지금 버전
 * @param approved 상대 지금 판이 승인본인가
 * @param title 상대 제목
 * @param fieldValues 상대 값 묶음(JSON 글)
 */
public record LinkedRecord(
    UUID archId,
    UUID id,
    String kind,
    String no,
    int version,
    boolean approved,
    @Nullable String title,
    String fieldValues) {}
