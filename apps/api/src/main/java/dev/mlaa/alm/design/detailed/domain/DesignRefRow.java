package dev.mlaa.alm.design.detailed.domain;

import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** 권한 설계 기록 고르기의 한 줄 */
public record DesignRefRow(UUID id, String no, @Nullable String title) {}
