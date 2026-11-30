package dev.mlaa.foundation.permission.domain;

import java.time.OffsetDateTime;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 팀 소속 한 줄 — 뺀 줄은 이력으로 남는다. 팀은 권한을 갖지 않는다.
 *
 * @param id 팀 소속
 * @param teamId 팀
 * @param teamName 팀 이름
 * @param memberId 구성원
 * @param memberName 구성원 이름
 * @param joinedAt 넣은 때
 * @param leftAt 뺀 때(비면 지금 소속)
 */
public record TeamMembershipRow(
    UUID id,
    UUID teamId,
    String teamName,
    UUID memberId,
    String memberName,
    OffsetDateTime joinedAt,
    @Nullable OffsetDateTime leftAt) {}
