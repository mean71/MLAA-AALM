package dev.mlaa.foundation.account.domain;

import java.util.UUID;

/**
 * 고칠 구성원의 지금 모습.
 *
 * @param id 구성원
 * @param email 지금 이메일
 * @param ownerMember 지금 소유자 계정에 연결된 사람인가
 */
public record MemberRef(UUID id, String email, boolean ownerMember) {}
