package dev.mlaa.alm.planning.work.domain;

import org.jspecify.annotations.Nullable;

/**
 * 작업의 지금 버전에서 쓰기 검사가 견주는 값.
 *
 * @param status 고른 상태(고르지 않았으면 null)
 * @param actualStartSrc 가져온 실제 시작(연-월-일 글, 없으면 null)
 * @param actualEndSrc 가져온 실제 끝
 * @param approved 지금 버전이 승인본인가
 */
public record WorkLatest(
    @Nullable String status,
    @Nullable String actualStartSrc,
    @Nullable String actualEndSrc,
    boolean approved) {}
