package dev.mlaa.global.common;

import java.util.UUID;

/**
 * 이 요청을 보낸 계정 — 세션에서 읽은 것.
 *
 * @param accountId 계정
 * @param organizationId 조직
 * @param linkId 계정 연결(계정 ↔ 구성원)
 * @param memberId 구성원
 * @param sessionId 로그인 세션
 * @param kind 계정 종류
 */
public record CurrentAccount(
    UUID accountId, UUID organizationId, UUID linkId, UUID memberId, UUID sessionId, String kind) {}
