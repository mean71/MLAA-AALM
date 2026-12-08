package dev.mlaa.alm.design.interfaces.domain;

import java.util.UUID;

/**
 * 기록 하나가 놓인 곳.
 *
 * @param projectId 프로젝트
 * @param kind 종류
 */
public record RecordPlace(UUID projectId, String kind) {}
