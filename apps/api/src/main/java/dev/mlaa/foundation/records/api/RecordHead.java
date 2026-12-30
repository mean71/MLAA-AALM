package dev.mlaa.foundation.records.api;

import java.time.OffsetDateTime;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 공개 면으로 넘기는 기록 한 줄과 그 한 버전 — 기록 줄(RecordRow)과 칸이 같다. 매퍼는 공개 면을, 공개 면은 도메인을 모르므로(계층 규칙) 같은 칸을 따로
 * 둔다. 둘의 칸 이름 · 형식이 같음은 시험이 지킨다.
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
public record RecordHead(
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
