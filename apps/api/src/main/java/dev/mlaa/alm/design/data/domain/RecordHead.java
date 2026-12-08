package dev.mlaa.alm.design.data.domain;

import java.util.UUID;

/**
 * 기록 하나의 머리 — 어느 프로젝트의 어느 종류인가.
 *
 * @param projectId 프로젝트
 * @param kind 종류
 */
public record RecordHead(UUID projectId, String kind) {}
