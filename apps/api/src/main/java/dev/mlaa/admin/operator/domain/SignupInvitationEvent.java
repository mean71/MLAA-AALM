package dev.mlaa.admin.operator.domain;

import java.time.OffsetDateTime;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 가입 초대의 발급 · 회수 사건 한 줄(초대 사건 읽기 함수가 돌려준 것).
 *
 * @param invitationId 초대
 * @param kind 가입 초대 발급 · 가입 초대 회수
 * @param at 시각
 * @param reason 이유(회수 사건)
 */
public record SignupInvitationEvent(
    UUID invitationId, String kind, OffsetDateTime at, @Nullable String reason) {}
