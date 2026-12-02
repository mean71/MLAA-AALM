package dev.mlaa.foundation.changerequest.domain;

import java.time.OffsetDateTime;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 재확인 대상 한 줄.
 *
 * @param id 재확인 대상
 * @param causeKind 원인 기록의 종류
 * @param causeId 원인 기록
 * @param causeVersion 원인 기록의 새 버전
 * @param targetId 영향받는 기록
 * @param targetVersion 영향받는 기록이 기대던 버전
 * @param viaKind 후보가 된 추적 링크 종류
 * @param close 해결 유형(열려 있으면 빔)
 * @param reason 영향 없음 이유
 * @param closedBy 닫은 계정
 * @param closedAt 닫은 시각
 * @param targetItem 영향받은 기록의 줄(줄 링크일 때)
 */
public record RecheckTargetRow(
    UUID id,
    String causeKind,
    UUID causeId,
    int causeVersion,
    UUID targetId,
    int targetVersion,
    String viaKind,
    @Nullable String close,
    @Nullable String reason,
    @Nullable UUID closedBy,
    @Nullable OffsetDateTime closedAt,
    @Nullable String targetItem) {}
