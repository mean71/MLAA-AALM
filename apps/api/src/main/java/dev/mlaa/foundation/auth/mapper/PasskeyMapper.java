package dev.mlaa.foundation.auth.mapper;

import dev.mlaa.foundation.auth.domain.ActivationCode;
import dev.mlaa.foundation.auth.domain.LinkedAccount;
import dev.mlaa.foundation.auth.domain.StoredCredential;
import dev.mlaa.foundation.auth.domain.MyCredential;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.jspecify.annotations.Nullable;

/** 패스키 자격과 등록 코드 */
@Mapper
public interface PasskeyMapper {

  /** 코드 해시로 한 줄(인증 범위) */
  @Nullable ActivationCode activationByHash(@Param("hash") byte[] hash);

  /** 그 줄을 잠근다(조직 맥락) */
  @Nullable ActivationCode activationForUpdate(@Param("id") UUID id);

  @Nullable LinkedAccount linkedAccount(@Param("linkId") UUID linkId);

  /** 사용자 핸들의 계정 연결(조직 맥락 — 끊지 않은 연결) */
  @Nullable LinkedAccount linkedAccountByHandle(@Param("userHandle") byte[] userHandle);

  int activeCredentials(@Param("linkId") UUID linkId);

  /** 자격 ID로 한 줄 — 인증 범위에서는 어느 조직의 줄이든 그 하나가 읽힌다 */
  @Nullable StoredCredential credentialById(@Param("credentialId") byte[] credentialId);

  List<StoredCredential> credentialsByHandle(@Param("userHandle") byte[] userHandle);

  void insertCredential(
      @Param("id") UUID id,
      @Param("organizationId") UUID organizationId,
      @Param("linkId") UUID linkId,
      @Param("credentialId") byte[] credentialId,
      @Param("publicKey") byte[] publicKey,
      @Param("signCount") long signCount,
      @Param("attestationObject") byte[] attestationObject,
      @Param("clientData") byte @Nullable [] clientData,
      @Param("transports") String transports,
      @Param("uvInitialized") boolean uvInitialized,
      @Param("backupEligible") boolean backupEligible,
      @Param("backupState") boolean backupState,
      @Param("label") @Nullable String label);

  void updateCredentialUse(
      @Param("id") UUID id,
      @Param("signCount") long signCount,
      @Param("uvInitialized") boolean uvInitialized,
      @Param("backupState") boolean backupState);

  /** 그 연결의 패스키 — 지운 것까지(조직 맥락) */
  List<MyCredential> myCredentials(@Param("linkId") UUID linkId);

  /** 그 연결의 지우지 않은 패스키 ID를 잠그고 읽는다 — 동시에 지워 하나도 남지 않는 일을 막는다 */
  List<UUID> lockActiveCredentials(@Param("linkId") UUID linkId);

  /** 그 연결의 패스키 하나를 지운다(지운 시각만 남김) — 바뀐 줄 수 */
  int removeCredential(@Param("id") UUID id, @Param("linkId") UUID linkId);

  void markActivationUsed(
      @Param("id") UUID id,
      @Param("authenticatorId") UUID authenticatorId,
      @Param("usedAt") OffsetDateTime usedAt);

  void markSignupDone(@Param("organizationId") UUID organizationId, @Param("at") OffsetDateTime at);
}
