package dev.mlaa.foundation.account.mapper;

import dev.mlaa.foundation.account.domain.ActionGrantRow;
import dev.mlaa.foundation.account.domain.ActivationCodeRow;
import dev.mlaa.foundation.account.domain.EffectiveActionRow;
import dev.mlaa.foundation.account.domain.GrantRow;
import dev.mlaa.foundation.account.domain.MemberChoiceRow;
import dev.mlaa.foundation.account.domain.MemberRef;
import dev.mlaa.foundation.account.domain.MembershipRow;
import dev.mlaa.foundation.account.domain.OrgAccountRow;
import dev.mlaa.foundation.account.domain.RoleRef;
import dev.mlaa.global.common.ListConditions;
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

  /** 바탕 역할(조직 구성원) — 허용 행위가 없는 제품 기본 일반 역할. 모든 업무 계정에 붙는다 */
  @Nullable UUID baseRole();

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

  /** 조직 줄을 FOR SHARE로 잡고 지금 소유자 계정을 읽는다 */
  UUID ownerAccountForShare(@Param("organizationId") UUID organizationId);

  /** 계정 한 줄을 잠그고 읽는다 */
  @Nullable OrgAccountRow accountForUpdate(@Param("accountId") UUID accountId);

  @Nullable String memberEmail(@Param("memberId") UUID memberId);

  void insertLink(
      @Param("id") UUID id,
      @Param("organizationId") UUID organizationId,
      @Param("accountId") UUID accountId,
      @Param("memberId") UUID memberId,
      @Param("confirmed") @Nullable Boolean confirmed);

  /** 활성화 코드 — 링크 메일을 보낼 때만 발행 의도 ID가 있다. 발급자는 설치 명령이면 비운다 */
  void insertActivationCode(
      @Param("id") UUID id,
      @Param("organizationId") UUID organizationId,
      @Param("hash") byte[] hash,
      @Param("linkId") UUID linkId,
      @Param("issuerId") @Nullable UUID issuerId,
      @Param("memberId") UUID memberId,
      @Param("expiresAt") OffsetDateTime expiresAt,
      @Param("mailIntent") @Nullable UUID mailIntent);

  /** 연결 끊기 — 끊은 줄 수 */
  int unlink(@Param("linkId") UUID linkId);

  /** 그 연결의 쓰지 않은 활성화 코드 철회 — 철회한 수 */
  int revokeUnusedCodes(@Param("linkId") UUID linkId);

  /** 폐기 시각 — 바꾼 줄 수 */
  int retire(@Param("accountId") UUID accountId);

  void bumpAuthzVersion(@Param("organizationId") UUID organizationId);

  int countAccounts(@Param("conditions") ListConditions conditions);

  List<OrgAccountRow> accounts(@Param("conditions") ListConditions conditions);

  @Nullable OrgAccountRow account(@Param("accountId") UUID accountId);

  /** 계정들의 역할 할당(accountId가 없으면 조직 전체) */
  List<GrantRow> grants(@Param("accountId") @Nullable UUID accountId);

  /** 계정에 이을 구성원 — 떠났거나 지운 구성원 · 탈퇴 표지는 뺀다. 이어진 계정이 없는 구성원 → 이름 → ID */
  List<MemberChoiceRow> members(
      @Param("search") @Nullable String search,
      @Param("limit") int limit,
      @Param("offset") long offset);

  int countMembers(@Param("search") @Nullable String search);

  /** 계정의 유효 권한 — 권한 판정과 같은 원천. 줄마다 온 곳(역할 할당 · 직접 허용) 하나 */
  List<EffectiveActionRow> effectiveActions(@Param("accountId") UUID accountId);

  /** 계정에 직접 켠 행위(끈 것 포함) — 상태는 계산 */
  List<ActionGrantRow> actionGrants(@Param("accountId") UUID accountId);

  /** 구성원의 팀 소속 줄(뺀 줄 포함) */
  List<MembershipRow> memberships(@Param("memberId") UUID memberId);

  @Nullable MemberRef memberForUpdate(@Param("memberId") UUID memberId);

  void updateMember(
      @Param("memberId") UUID memberId,
      @Param("name") String name,
      @Param("email") String email,
      @Param("phone") @Nullable String phone,
      @Param("emailChanged") boolean emailChanged);

  @Nullable ActivationCodeRow codeForUpdate(@Param("codeId") UUID codeId);

  boolean linkHasPasskey(@Param("linkId") UUID linkId);

  /** 그 계정의 활성화 코드 수(발급자 무관 — 조직 경계는 DB 격리) */
  int countAccountCodes(
      @Param("accountId") UUID accountId, @Param("conditions") ListConditions conditions);

  /** 그 계정의 활성화 코드(발급자 무관 — 조직 경계는 DB 격리) */
  List<ActivationCodeRow> accountCodes(
      @Param("accountId") UUID accountId, @Param("conditions") ListConditions conditions);

  /** 쓰지 않았고 철회되지 않은 코드만 — 바꾼 줄 수 */
  int revokeCode(@Param("codeId") UUID codeId);
}
