package dev.mlaa.foundation.changerequest.domain;

import java.util.UUID;

/**
 * 그 뒤 후보 걷기의 한 줄 — 기록과 그 기록에 닿은 가장 얕은 깊이.
 *
 * @param id 기록
 * @param depth 가장 얕은 깊이(1단계 기록이 1)
 */
public record WalkRow(UUID id, int depth) {}
