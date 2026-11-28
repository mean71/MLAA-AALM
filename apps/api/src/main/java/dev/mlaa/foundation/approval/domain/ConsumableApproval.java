package dev.mlaa.foundation.approval.domain;

import java.time.OffsetDateTime;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** 소비할 승인과 도전값의 결박. */
public record ConsumableApproval(
    String targetKind,
    @Nullable UUID targetId,
    int targetVersion,
    UUID requesterId,
    UUID accountId,
    UUID linkId,
    UUID scope,
    String actionId,
    @Nullable String digest,
    OffsetDateTime at,
    boolean used,
    boolean activeLink) {}
