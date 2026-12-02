package dev.mlaa.foundation.changerequest.domain;

import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 재확인 대상 한 줄의 표지 — 낡은 링크 · 가리키는 기록 목록에 붙인다.
 *
 * @param targetId 영향받는 기록
 * @param causeId 원인 기록
 * @param targetVersion 기대던 판
 * @param close 해결 유형(열려 있으면 빔)
 */
public record RecheckMark(
    UUID targetId, @Nullable UUID causeId, int targetVersion, @Nullable String close) {}
