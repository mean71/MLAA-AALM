package dev.mlaa.foundation.changerequest.domain;

import java.time.OffsetDateTime;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 재확인 대상 목록의 한 줄 — 줄의 값과 두 기록의 이름을 한 조회에 싣는다(화면이 줄마다 기록을 따로 읽지 않게).
 *
 * @param id 재확인 대상
 * @param causeKind 원인 기록의 종류
 * @param causeId 원인 기록
 * @param causeVersion 원인 기록의 새 버전
 * @param causeNo 원인 기록의 번호 — 원인 기록이 이 프로젝트의 것일 때만
 * @param causeTitle 원인 기록의 지금 제목 — 원인 기록이 이 프로젝트의 것일 때만
 * @param targetId 영향받는 기록
 * @param targetVersion 영향받는 기록이 기대던 버전
 * @param targetKind 영향받는 기록의 종류
 * @param targetNo 영향받는 기록의 번호
 * @param targetTitle 영향받는 기록의 지금 제목
 * @param viaKind 후보가 된 추적 링크 종류
 * @param close 해결 유형(열려 있으면 빔)
 * @param reason 영향 없음 이유
 * @param closedBy 닫은 계정
 * @param closedAt 닫은 시각
 */
public record RecheckTargetListRow(
    UUID id,
    String causeKind,
    UUID causeId,
    int causeVersion,
    @Nullable String causeNo,
    @Nullable String causeTitle,
    UUID targetId,
    int targetVersion,
    String targetKind,
    String targetNo,
    @Nullable String targetTitle,
    String viaKind,
    @Nullable String close,
    @Nullable String reason,
    @Nullable UUID closedBy,
    @Nullable OffsetDateTime closedAt) {}
