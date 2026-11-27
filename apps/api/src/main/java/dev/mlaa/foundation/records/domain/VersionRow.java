package dev.mlaa.foundation.records.domain;

import java.time.OffsetDateTime;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** 기록 버전 이력 — 저장할 때의 출처와 보관 상태를 그대로 읽는다. */
public record VersionRow(
    int version,
    UUID accountId,
    OffsetDateTime at,
    String origin,
    @Nullable UUID proposalId,
    @Nullable UUID importRunId,
    boolean approved,
    boolean archived) {}
