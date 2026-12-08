package dev.mlaa.alm.design.screen.domain;

import java.time.OffsetDateTime;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 화면 목록의 한 줄 — 화면 기록의 지금 버전과 계산 값.
 *
 * @param id 화면 기록
 * @param no 기록 번호
 * @param title 화면 이름
 * @param extNo 화면 번호(원래 번호)
 * @param pageKind 페이지 종류
 * @param parentId 부모 화면(없으면 null)
 * @param parentNo 부모 화면 기록 번호
 * @param parentTitle 부모 화면 이름
 * @param parentExtNo 부모 화면 번호
 * @param version 지금 버전
 * @param approvedVersion 승인본 버전(없으면 null)
 * @param changedAt 지금 버전을 쓴 때
 * @param designId 이 화면의 화면 설계서(없으면 null)
 */
public record ScreenListRow(
    UUID id,
    String no,
    @Nullable String title,
    @Nullable String extNo,
    @Nullable String pageKind,
    @Nullable UUID parentId,
    @Nullable String parentNo,
    @Nullable String parentTitle,
    @Nullable String parentExtNo,
    int version,
    @Nullable Integer approvedVersion,
    OffsetDateTime changedAt,
    @Nullable UUID designId) {}
