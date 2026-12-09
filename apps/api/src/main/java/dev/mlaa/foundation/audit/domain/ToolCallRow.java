package dev.mlaa.foundation.audit.domain;

import java.time.Instant;
import java.util.UUID;

/** 한도를 셀 때 읽는 접근 기록 한 줄 */
public record ToolCallRow(UUID connectionId, String tool, Instant at) {}
