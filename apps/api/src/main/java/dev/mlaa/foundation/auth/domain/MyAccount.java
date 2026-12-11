package dev.mlaa.foundation.auth.domain;

import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 내 계정 조회의 한 줄.
 *
 * @param id 계정
 * @param kind 계정 종류
 * @param memberName 구성원 이름
 * @param memberId 구성원
 * @param email 이메일
 * @param memberVersion 구성원 버전(표시 이름을 고칠 때 맞춰 보낸다)
 * @param roleId 조직 범위의 역할(있으면)
 * @param organizationId 조직
 * @param organizationName 조직 이름
 */
public record MyAccount(
    UUID id,
    String kind,
    String memberName,
    UUID memberId,
    String email,
    Integer memberVersion,
    @Nullable UUID roleId,
    UUID organizationId,
    String organizationName) {}
