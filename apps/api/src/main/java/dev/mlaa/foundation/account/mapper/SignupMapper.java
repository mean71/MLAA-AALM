package dev.mlaa.foundation.account.mapper;

import dev.mlaa.foundation.account.domain.BaseRole;
import java.time.OffsetDateTime;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.jspecify.annotations.Nullable;

/** 가입이 한 트랜잭션에서 넣는 줄들 */
@Mapper
public interface SignupMapper {

  /** 가입 판정을 한 줄로 세운다 — 이 트랜잭션이 끝날 때까지 다른 가입은 기다린다 */
  @Nullable String lockSignups();

  /** 초대를 쓴 것으로 적는다. 쓸 수 있는 초대였으면 1 */
  int useInvitation(@Param("codeHash") byte[] codeHash, @Param("now") OffsetDateTime now);

  /** 인증번호 기록에 이 가입의 구성원을 적는다. 아직 어느 가입도 쓰지 않은 줄이었으면 1 */
  int claimEmailCode(@Param("id") UUID id, @Param("memberId") UUID memberId);

  /** 조직에 속하지 않는 주인 역할. 없으면 null */
  @Nullable BaseRole ownerRole();

  void insertOrganization(
      @Param("id") UUID id,
      @Param("name") String name,
      @Param("ownerId") UUID ownerId,
      @Param("addressHash") byte[] addressHash);

  void insertPolicy(@Param("organizationId") UUID organizationId);

  void insertConfirmPolicies(@Param("organizationId") UUID organizationId);

  void insertOwnerAccount(@Param("id") UUID id, @Param("organizationId") UUID organizationId);

  void insertMember(
      @Param("id") UUID id,
      @Param("organizationId") UUID organizationId,
      @Param("email") String email,
      @Param("name") String name,
      @Param("verifiedAt") OffsetDateTime verifiedAt,
      @Param("verifiedHash") byte[] verifiedHash);

  void insertLink(
      @Param("id") UUID id,
      @Param("organizationId") UUID organizationId,
      @Param("accountId") UUID accountId,
      @Param("memberId") UUID memberId);

  void insertOwnerGrant(
      @Param("id") UUID id,
      @Param("organizationId") UUID organizationId,
      @Param("accountId") UUID accountId,
      @Param("roleId") UUID roleId,
      @Param("roleVersion") int roleVersion);

  void insertConsent(
      @Param("organizationId") UUID organizationId,
      @Param("memberId") UUID memberId,
      @Param("item") String item,
      @Param("legalKind") @Nullable String legalKind,
      @Param("legalVersion") @Nullable Integer legalVersion,
      @Param("basis") String basis,
      @Param("choice") String choice);

  void insertRegistrationCode(
      @Param("id") UUID id,
      @Param("organizationId") UUID organizationId,
      @Param("hash") byte[] hash,
      @Param("linkId") UUID linkId,
      @Param("memberId") UUID memberId,
      @Param("expiresAt") OffsetDateTime expiresAt);

  void insertRecoveryCode(
      @Param("id") UUID id,
      @Param("organizationId") UUID organizationId,
      @Param("linkId") UUID linkId,
      @Param("hash") byte[] hash);
}
