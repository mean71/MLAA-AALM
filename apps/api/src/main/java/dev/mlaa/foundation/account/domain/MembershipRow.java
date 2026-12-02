package dev.mlaa.foundation.account.domain;

import java.time.OffsetDateTime;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 구성원의 팀 소속 한 줄(뺀 줄도 이력으로 남는다).
 *
 * @param id 팀 소속
 * @param teamId 팀
 * @param teamName 팀 이름
 * @param memberId 구성원
 * @param memberName 구성원 이름
 * @param joinedAt 넣은 때
 * @param leftAt 뺀 때(비면 지금 소속)
 */
public record MembershipRow(
    UUID id,
    UUID teamId,
    String teamName,
    UUID memberId,
    String memberName,
    OffsetDateTime joinedAt,
    @Nullable OffsetDateTime leftAt) {}
