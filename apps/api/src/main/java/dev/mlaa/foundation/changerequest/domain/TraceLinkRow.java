package dev.mlaa.foundation.changerequest.domain;

import java.time.OffsetDateTime;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 추적 링크 한 줄과, 보는 기록에서 본 표시 상대(나감이면 상대 끝, 들어옴이면 출발 끝).
 *
 * @param id 추적 링크
 * @param fromId 출발 기록
 * @param toId 상대 기록
 * @param toVersion 이을 때의 상대 버전
 * @param kind 링크 종류
 * @param fromVersion 출발 기록의 그때 버전(옛 링크는 빔 — 판 미확인)
 * @param toPubId 상대 확정본(기록 상대면 빔)
 * @param fromItem 출발 줄 ID
 * @param toItem 상대 줄 ID
 * @param toClause 상대 조항
 * @param fromField 칸이 가리켜서 생긴 연결이면 그 칸
 * @param endedAt 끊은 때
 * @param otherLatest 표시 상대의 지금 버전
 * @param otherArchived 표시 상대가 보관 상태인가
 * @param otherId 표시 상대
 * @param otherProjectId 표시 상대의 프로젝트
 * @param otherKind 표시 상대의 종류
 * @param otherNo 표시 상대의 번호
 * @param otherTitle 표시 상대의 지금 제목
 */
public record TraceLinkRow(
    UUID id,
    UUID fromId,
    UUID toId,
    int toVersion,
    String kind,
    @Nullable Integer fromVersion,
    @Nullable UUID toPubId,
    @Nullable Integer fromItem,
    @Nullable Integer toItem,
    @Nullable String toClause,
    @Nullable String fromField,
    @Nullable OffsetDateTime endedAt,
    int otherLatest,
    boolean otherArchived,
    UUID otherId,
    UUID otherProjectId,
    String otherKind,
    String otherNo,
    @Nullable String otherTitle) {}
