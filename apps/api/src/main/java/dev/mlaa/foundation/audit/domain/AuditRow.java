package dev.mlaa.foundation.audit.domain;

import java.time.OffsetDateTime;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 감사 기록 한 줄.
 *
 * @param id 감사 기록
 * @param accountId 누가
 * @param connectionId 에이전트 연결
 * @param actorName 그 계정의 구성원 이름(표시)
 * @param origin 출처
 * @param actionId 무엇을(행위)
 * @param targetKind 대상 종류
 * @param targetId 대상
 * @param fromVersion 어느 버전에서
 * @param toVersion 어느 버전으로
 * @param basis 근거
 * @param at 때
 * @param decision 판정 결과
 * @param reason 거부한 까닭
 */
public record AuditRow(
    UUID id,
    @Nullable UUID accountId,
    @Nullable UUID connectionId,
    @Nullable String actorName,
    String origin,
    String actionId,
    @Nullable String targetKind,
    @Nullable UUID targetId,
    @Nullable Integer fromVersion,
    @Nullable Integer toVersion,
    @Nullable String basis,
    OffsetDateTime at,
    String decision,
    @Nullable String reason) {}
