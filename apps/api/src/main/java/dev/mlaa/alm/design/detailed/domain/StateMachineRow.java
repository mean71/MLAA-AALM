package dev.mlaa.alm.design.detailed.domain;

import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 상태 전이 기록 하나의 살필 것 — 상태 이름은 줄바꿈으로 이은 글(없으면 null).
 *
 * @param unreachable 시작이 아닌데 들어오는 전이가 없는 상태
 * @param deadEnd 끝이 아닌데 나가는 전이가 없는 상태
 * @param tested 시험 케이스와 추적 링크로 이어졌는가
 */
public record StateMachineRow(
    UUID id,
    int states,
    int transitions,
    @Nullable String unreachable,
    @Nullable String deadEnd,
    boolean tested) {}
