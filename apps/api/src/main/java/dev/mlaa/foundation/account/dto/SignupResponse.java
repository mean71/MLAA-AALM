package dev.mlaa.foundation.account.dto;

import com.fasterxml.jackson.annotation.JsonProperty;
import java.time.OffsetDateTime;
import java.util.UUID;

/**
 * 가입 결과. 등록 코드와 복구 코드의 원문은 이 응답에서만 나간다(서버에는 해시만 남는다).
 *
 * @param organizationId 조직
 * @param accountId 소유자 계정
 * @param memberId 구성원
 * @param registrationCode 패스키 등록에 한 번 쓰는 코드
 * @param registrationCodeExpiresAt 등록 코드의 기한
 * @param recoveryCode 복구 코드 — 사람이 따로 보관한다
 */
public record SignupResponse(
    @JsonProperty("organization_id") UUID organizationId,
    @JsonProperty("account_id") UUID accountId,
    @JsonProperty("member_id") UUID memberId,
    @JsonProperty("registration_code") String registrationCode,
    @JsonProperty("registration_code_expires_at") OffsetDateTime registrationCodeExpiresAt,
    @JsonProperty("recovery_code") String recoveryCode) {}
