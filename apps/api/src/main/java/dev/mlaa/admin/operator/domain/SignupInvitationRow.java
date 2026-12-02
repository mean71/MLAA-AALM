package dev.mlaa.admin.operator.domain;

import java.time.OffsetDateTime;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 가입 초대 한 줄(코드 해시는 읽지 않는다).
 *
 * @param id 초대
 * @param memo 받는 사람 메모
 * @param status 안 쓰임 · 쓰임 · 기한 지남 · 회수됨(읽는 때 기준으로 계산)
 * @param expire 기한이 끝나는 시각
 * @param issuerId 만든 서비스 관리자 계정
 * @param usedAt 쓰인 때
 * @param revokedAt 회수한 때
 */
public record SignupInvitationRow(
    UUID id,
    @Nullable String memo,
    String status,
    OffsetDateTime expire,
    UUID issuerId,
    @Nullable OffsetDateTime usedAt,
    @Nullable OffsetDateTime revokedAt) {}
