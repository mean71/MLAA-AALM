package dev.mlaa.foundation.changerequest.domain;

import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 같은 변경 요청으로 함께 반영된 두 대상 사이의, 상대의 새 판보다 옛 판을 가리키는 끊지 않은 링크.
 *
 * @param id 링크
 * @param fromId 출발 기록
 * @param toId 상대 기록
 * @param fromField 칸 참조면 출발 칸(사람이 이은 링크면 없음)
 * @param fromVersion 출발 기록의 그때 판
 */
public record SameRequestLink(
    UUID id, UUID fromId, UUID toId, @Nullable String fromField, @Nullable Integer fromVersion) {}
