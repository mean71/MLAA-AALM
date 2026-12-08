package dev.mlaa.alm.design.detailed.domain;

import java.time.OffsetDateTime;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** 권한 설계 기록의 지금 버전 머리 */
public record AuthzHeadRow(
    UUID id,
    String no,
    int version,
    @Nullable Integer approvedVersion,
    @Nullable String title,
    @Nullable String system,
    OffsetDateTime at) {}
