package dev.mlaa.alm.planning.work.domain;

import java.util.UUID;

/**
 * 지금 담당 한 줄.
 *
 * @param id 담당 줄
 * @param targetId 담당하는 기록
 * @param memberId 담당 구성원
 * @param connected 그 구성원이 지금 작업 계정에 이어져 있는가 — 탈퇴 · 파기 표지면 아니오
 */
public record AssignmentRow(UUID id, UUID targetId, UUID memberId, boolean connected) {}
