package dev.mlaa.foundation.records.domain;

import java.time.OffsetDateTime;
import java.util.UUID;

/**
 * 기록 하나가 마지막으로 바뀐 때(조회 줄).
 *
 * @param id 기록
 * @param kind 종류
 * @param no 번호
 * @param latestVersion 지금 버전
 * @param changedAt 지금 버전을 넣은 때와 휴지통에 넣은 때 가운데 늦은 것
 * @param trashed 휴지통에 있는가
 */
public record LastChangeRow(
    UUID id,
    String kind,
    String no,
    int latestVersion,
    OffsetDateTime changedAt,
    boolean trashed) {}
