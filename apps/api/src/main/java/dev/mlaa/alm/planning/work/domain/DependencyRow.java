package dev.mlaa.alm.planning.work.domain;

import java.time.OffsetDateTime;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 작업 사이의 의존 한 줄 — 뒤 작업이 앞 작업을 기다린다.
 *
 * @param afterVersion 뒤 작업의 지금 버전
 * @param afterStatus 뒤 작업의 보이는 상태(계산)
 * @param beforeVersion 의존을 걸 때의 앞 작업 버전
 * @param beforeDone 앞 작업의 고른 상태가 완료인가
 * @param endedAt 끊은 시각(걸려 있으면 null)
 */
public record DependencyRow(
    UUID id,
    String kind,
    UUID afterId,
    String afterNo,
    int afterVersion,
    @Nullable String afterName,
    String afterStatus,
    UUID beforeId,
    String beforeNo,
    int beforeVersion,
    @Nullable String beforeName,
    boolean beforeDone,
    @Nullable OffsetDateTime endedAt) {}
