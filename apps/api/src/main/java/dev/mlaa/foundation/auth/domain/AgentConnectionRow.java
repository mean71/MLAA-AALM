package dev.mlaa.foundation.auth.domain;

import java.time.OffsetDateTime;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** 내 에이전트 연결 한 줄 — 상태는 저장하지 않고 읽을 때 셈한다(유효 · 만료됨 · 철회됨) */
public record AgentConnectionRow(
    UUID id,
    String name,
    String clientName,
    boolean scopeWrite,
    OffsetDateTime connectedAt,
    String state,
    @Nullable OffsetDateTime revokedAt) {}
