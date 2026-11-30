package dev.mlaa.foundation.changerequest.domain;

import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 새 버전이 된 기록을 옛 버전으로 가리키는 열린 추적 링크 하나 — 재확인 대상이 될 후보.
 *
 * @param fromId 가리키는 기록
 * @param fromVersion 가리키는 기록의 지금 버전
 * @param kind 추적 링크 종류
 * @param fromItem 가리키는 줄
 * @param toItem 가리킨 조항
 */
public record StaleReference(
    UUID fromId,
    int fromVersion,
    String kind,
    @Nullable String fromItem,
    @Nullable String toItem) {}
