package dev.mlaa.foundation.auth.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonProperty;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 내 계정.
 *
 * @param id 계정
 * @param kind 계정 종류
 * @param memberName 구성원 이름
 * @param memberId 구성원
 * @param email 이메일
 * @param memberVersion 구성원 버전
 * @param roleId 조직 범위의 역할
 * @param scopeKind 그 역할의 범위
 * @param organizationId 조직
 * @param organizationName 조직 이름
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record MeResponse(
    UUID id,
    String kind,
    @JsonProperty("member_name") String memberName,
    @JsonProperty("mem_id") UUID memberId,
    String email,
    @JsonProperty("mem_ver") int memberVersion,
    @JsonProperty("role_id") @Nullable UUID roleId,
    @JsonProperty("scope_kind") @Nullable String scopeKind,
    @JsonProperty("org_id") UUID organizationId,
    @JsonProperty("org_name") String organizationName) {}
