package dev.mlaa.alm.design.architecture.domain;

import java.util.UUID;

/** 아키텍처 요소에 닿는, 끊기지 않은 추적 링크 하나 — 상대는 아키텍처 요소이거나 결정 */
public record ArchitectureEdgeRow(UUID id, String kind, UUID fromId, UUID toId) {}
