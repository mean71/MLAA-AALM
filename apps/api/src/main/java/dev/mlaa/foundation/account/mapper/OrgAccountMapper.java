package dev.mlaa.foundation.account.mapper;

import dev.mlaa.foundation.account.domain.GrantRow;
import dev.mlaa.foundation.account.domain.OrgAccountRow;
import dev.mlaa.foundation.account.domain.RoleRef;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.jspecify.annotations.Nullable;

/** 조직의 구성원 · 계정 · 연결 */
@Mapper
public interface OrgAccountMapper {

  void insertMember(
      @Param("id") UUID id,
      @Param("organizationId") UUID organizationId,
      @Param("email") String email,
      @Param("name") String name,
      @Param("phone") @Nullable String phone);

  void insertAccount(
      @Param("id") UUID id,
      @Param("organizationId") UUID organizationId,
      @Param("issuerId") UUID issuerId);

  /** 역할의 지금 모습. 위임 판정은 공통 권한 판정 면을 쓴다. */
  @Nullable RoleRef role(@Param("roleId") UUID roleId);

  boolean projectExists(@Param("projectId") UUID projectId);

  void insertGrant(
      @Param("id") UUID id,
      @Param("organizationId") UUID organizationId,
      @Param("accountId") UUID accountId,
      @Param("roleId") UUID roleId,
      @Param("roleVersion") int roleVersion,
      @Param("roleClass") String roleClass,
      @Param("scopeKind") String scopeKind,
      @Param("projectId") @Nullable UUID projectId,
      @Param("grantorId") UUID grantorId,
      @Param("basisGrantId") UUID basisGrantId,
      @Param("basisVersion") int basisVersion);

  /** 계정 한 줄을 잠그고 읽는다 */
  @Nullable OrgAccountRow accountForUpdate(@Param("accountId") UUID accountId);

  @Nullable String memberEmail(@Param("memberId") UUID memberId);

  void insertLink(
      @Param("id") UUID id,
      @Param("organizationId") UUID organizationId,
      @Param("accountId") UUID accountId,
      @Param("memberId") UUID memberId,
      @Param("confirmed") @Nullable Boolean confirmed);

  void insertActivationCode(
      @Param("id") UUID id,
      @Param("organizationId") UUID organizationId,
      @Param("hash") byte[] hash,
      @Param("linkId") UUID linkId,
      @Param("issuerId") UUID issuerId,
      @Param("memberId") UUID memberId,
      @Param("expiresAt") OffsetDateTime expiresAt);

  int countAccounts();

  List<OrgAccountRow> accounts(@Param("limit") int limit, @Param("offset") int offset);

  @Nullable OrgAccountRow account(@Param("accountId") UUID accountId);

  /** 계정들의 역할 할당(accountId가 없으면 조직 전체) */
  List<GrantRow> grants(@Param("accountId") @Nullable UUID accountId);
}
