package dev.mlaa.foundation.records.domain;

import java.time.OffsetDateTime;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 기록 한 줄과 그 한 버전.
 *
 * @param id 기록
 * @param projectId 프로젝트
 * @param kind 종류
 * @param no 번호
 * @param trashedAt 휴지통에 넣은 때
 * @param version 버전
 * @param latestVersion 지금 버전
 * @param approvedVersion 승인본 버전(없으면 null)
 * @param title 제목
 * @param fieldValues 값 묶음(JSON 글)
 * @param at 그 버전을 넣은 때
 * @param accountId 그 버전을 넣은 계정
 * @param origin 들어온 길
 * @param approved 그 버전이 승인됐는가
 * @param description 그 버전의 설명
 * @param gitLink 그 버전의 Git 링크
 * @param trashedById 휴지통에 넣은 계정
 */
@org.springframework.modulith.NamedInterface("api")
public record RecordRow(
    UUID id,
    UUID projectId,
    String kind,
    String no,
    @Nullable OffsetDateTime trashedAt,
    int version,
    int latestVersion,
    @Nullable Integer approvedVersion,
    @Nullable String title,
    String fieldValues,
    OffsetDateTime at,
    UUID accountId,
    String origin,
    boolean approved,
    @Nullable String description,
    @Nullable String gitLink,
    @Nullable UUID trashedById) {}
