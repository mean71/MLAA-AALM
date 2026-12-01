package dev.mlaa.foundation.changerequest.domain;

import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 1단계 질의의 한 줄 — 대상의 옛 판을 가리키는 끊지 않은 링크를 (출발 기록 · 링크 종류 · 출발 줄 · 상대 줄)로 묶은 것.
 *
 * @param causeId 가리킨 대상 기록
 * @param fromId 영향 기록(링크의 출발)
 * @param fromLatest 영향 기록의 지금 판
 * @param kind 링크 종류
 * @param fromItem 출발 줄 ID(글)
 * @param toItem 상대 줄 ID(글)
 * @param viaVersion 링크가 가리킨 대상의 옛 판(묶인 링크 가운데 가장 낮은 판)
 * @param viaField 칸 참조면 칸 키
 * @param alreadyOpen 같은 원인 · 영향 기록 · 종류 · 출발 줄의 열린 재확인이 있음
 */
public record FirstLevelRow(
    UUID causeId,
    UUID fromId,
    int fromLatest,
    String kind,
    @Nullable String fromItem,
    @Nullable String toItem,
    int viaVersion,
    @Nullable String viaField,
    boolean alreadyOpen) {}
