package dev.mlaa.foundation.account.service;

import dev.mlaa.foundation.account.api.OperatorAccountsApi;
import dev.mlaa.foundation.account.domain.BaseRole;
import dev.mlaa.foundation.account.domain.FirstAdminRow;
import dev.mlaa.foundation.account.domain.IssuedCode;
import dev.mlaa.foundation.account.mapper.OperatorAccountMapper;
import dev.mlaa.foundation.account.mapper.OrgAccountMapper;
import dev.mlaa.foundation.account.mapper.SignupMapper;
import dev.mlaa.global.common.Ids;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * 운영 조직의 첫 계정들 — 설치 명령의 계정 쪽 일. 가입과 같은 줄(소유자 계정 · 확인 정책)은 가입의 SQL을, 구성원 · 연결 · 코드는 사람 길 발급과 같은 SQL
 * · 함수를 쓴다.
 */
@Service
class OperatorAccountsService implements OperatorAccountsApi {

  private final OperatorAccountMapper mapper;
  private final SignupMapper signups;
  private final OrgAccountMapper accounts;
  private final ActivationCodes codes;

  OperatorAccountsService(
      OperatorAccountMapper mapper,
      SignupMapper signups,
      OrgAccountMapper accounts,
      ActivationCodes codes) {
    this.mapper = mapper;
    this.signups = signups;
    this.accounts = accounts;
    this.codes = codes;
  }

  @Override
  @Transactional(propagation = Propagation.MANDATORY)
  public Installed install(
      UUID organizationId, UUID ownerAccountId, String adminName, String adminEmail) {
    BaseRole owner = signups.ownerRole();
    BaseRole service = mapper.serviceRole();
    if (owner == null || service == null) {
      throw new IllegalStateException("제품 기본 역할(소유자 · 서비스 관리자)이 준비되지 않았다");
    }
    signups.insertOwnerAccount(ownerAccountId, organizationId);
    signups.insertConfirmPolicies(organizationId);
    mapper.insertInstallGrant(
        Ids.next(), organizationId, ownerAccountId, owner.id(), owner.version(), "주인", "조직", "소유자");

    UUID memberId = Ids.next();
    accounts.insertMember(memberId, organizationId, adminEmail, adminName, null);
    accounts.insertLink(Ids.next(), organizationId, ownerAccountId, memberId, null);

    UUID adminAccountId = Ids.next();
    mapper.insertServiceAdminAccount(adminAccountId, organizationId);
    mapper.insertInstallGrant(
        Ids.next(),
        organizationId,
        adminAccountId,
        service.id(),
        service.version(),
        "서비스",
        "서비스",
        "서비스 관리자");
    UUID adminLinkId = Ids.next();
    accounts.insertLink(adminLinkId, organizationId, adminAccountId, memberId, null);
    IssuedCode code = codes.issue(organizationId, adminLinkId, memberId, null, Ids.next());
    return new Installed(adminAccountId, adminLinkId, memberId, newCode(code));
  }

  @Override
  @Transactional(propagation = Propagation.MANDATORY)
  public @Nullable FirstAdmin firstAdmin(UUID organizationId) {
    FirstAdminRow row = mapper.firstAdmin();
    return row == null
        ? null
        : new FirstAdmin(
            row.accountId(), row.linkId(), row.memberId(), row.email(), row.codeExpiresAt());
  }

  @Override
  @Transactional(propagation = Propagation.MANDATORY)
  public NewCode reissue(UUID organizationId, FirstAdmin admin) {
    accounts.revokeUnusedCodes(admin.adminLinkId());
    return newCode(
        codes.issue(organizationId, admin.adminLinkId(), admin.memberId(), null, Ids.next()));
  }

  private static NewCode newCode(IssuedCode code) {
    return new NewCode(code.id(), code.code(), code.expiresAt());
  }
}
