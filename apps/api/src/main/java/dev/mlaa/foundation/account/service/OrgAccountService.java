package dev.mlaa.foundation.account.service;

import dev.mlaa.foundation.account.domain.GrantRow;
import dev.mlaa.foundation.account.domain.OrgAccountRow;
import dev.mlaa.foundation.account.domain.RoleRef;
import dev.mlaa.foundation.account.dto.OrgAccountDtos.AccountCreate;
import dev.mlaa.foundation.account.dto.OrgAccountDtos.AccountDetail;
import dev.mlaa.foundation.account.dto.OrgAccountDtos.AccountItem;
import dev.mlaa.foundation.account.dto.OrgAccountDtos.AccountPage;
import dev.mlaa.foundation.account.dto.OrgAccountDtos.Created;
import dev.mlaa.foundation.account.dto.OrgAccountDtos.GrantLine;
import dev.mlaa.foundation.account.dto.OrgAccountDtos.LinkCreate;
import dev.mlaa.foundation.account.dto.OrgAccountDtos.Linked;
import dev.mlaa.foundation.account.dto.OrgAccountDtos.MemberCreate;
import dev.mlaa.foundation.account.dto.OrgAccountDtos.RoleGrant;
import dev.mlaa.foundation.account.dto.OrgAccountDtos.RoleLine;
import dev.mlaa.foundation.account.mapper.OrgAccountMapper;
import dev.mlaa.foundation.audit.api.AuditLog;
import dev.mlaa.global.common.CodeHasher;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.DbScope;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.Ids;
import dev.mlaa.global.common.MailPort;
import dev.mlaa.global.common.MlaaException;
import dev.mlaa.global.common.PublicLinks;
import dev.mlaa.global.port.AuthorizationPort;
import java.time.Clock;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/**
 * 조직의 구성원과 업무 계정 — 사람(구성원)과 로그인 주체(계정)는 따로 등록하고 연결로 잇는다.
 *
 * <p>계정은 연결 전에는 아무도 로그인하지 못한다. 연결하면 한 번 쓰는 활성화 코드가 나오고, 받은 사람이 그 코드로 이메일 인증과 패스키 등록을 마쳐야 로그인된다. 소유자
 * 계정은 여기서 만들지도 연결하지도 못한다(가입과 소유권 이전에서만).
 */
@Service
public class OrgAccountService {

  /** 정책 값(가설 — 측정 뒤 다시 정함) */
  static final Duration ACTIVATION_CODE_LIFETIME = Duration.ofDays(3);

  private static final int MAX_PAGE_SIZE = 100;

  private final OrgAccountMapper mapper;
  private final AuthorizationPort permissions;
  private final AuditLog audit;
  private final CodeHasher hasher;
  private final DbScope scope;
  private final Clock clock;
  private final MailPort mail;
  private final PublicLinks links;

  OrgAccountService(
      OrgAccountMapper mapper,
      AuthorizationPort permissions,
      AuditLog audit,
      CodeHasher hasher,
      DbScope scope,
      Clock clock,
      MailPort mail,
      PublicLinks links) {
    this.mapper = mapper;
    this.permissions = permissions;
    this.audit = audit;
    this.hasher = hasher;
    this.scope = scope;
    this.clock = clock;
    this.mail = mail;
    this.links = links;
  }

  @Transactional
  public Created createMember(CurrentAccount current, MemberCreate request) {
    return AuditLog.attempt(
        audit, current, "P-MEMBER-WRITE", null, () -> createMemberWork(current, request));
  }

  private Created createMemberWork(CurrentAccount current, MemberCreate request) {
    scope.organization(current.organizationId());
    permissions.require(current, "P-MEMBER-WRITE", null);
    UUID id = Ids.next();
    String phone = request.phone();
    mapper.insertMember(
        id,
        current.organizationId(),
        request.email().strip().toLowerCase(Locale.ROOT),
        request.name().strip(),
        phone == null || phone.isBlank() ? null : phone.strip());
    audit.allowed(current.organizationId(), current.accountId(), "P-MEMBER-WRITE", id);
    return new Created(id);
  }

  @Transactional
  public Created issueAccount(CurrentAccount current, AccountCreate request) {
    return AuditLog.attempt(
        audit, current, "P-ACCOUNT-ISSUE", null, () -> issueAccountWork(current, request));
  }

  private Created issueAccountWork(CurrentAccount current, AccountCreate request) {
    scope.organization(current.organizationId());
    permissions.require(current, "P-ACCOUNT-ISSUE", null);
    UUID accountId = Ids.next();
    mapper.insertAccount(accountId, current.organizationId(), current.accountId());
    for (RoleGrant grant : request.roleGrants()) {
      grant(current, accountId, grant);
    }
    audit.allowed(current.organizationId(), current.accountId(), "P-ACCOUNT-ISSUE", accountId);
    return new Created(accountId);
  }

  /** 발급 때 붙이는 역할도 주는 사람의 위임 상한 안뿐이다 */
  private void grant(CurrentAccount current, UUID accountId, RoleGrant grant) {
    boolean project = grant.scopeKind().equals("프로젝트");
    UUID projectId = grant.projectId();
    if (!(project || grant.scopeKind().equals("조직")) || project != (projectId != null)) {
      throw new MlaaException(ErrorCode.SCHEMA_VIOLATION, "역할의 범위가 맞지 않습니다");
    }
    if (projectId != null && !mapper.projectExists(projectId)) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "프로젝트를 찾을 수 없습니다");
    }
    RoleRef role = mapper.role(grant.roleId());
    if (role == null || role.roleClass().equals("주인") || role.roleClass().equals("서비스")) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "줄 수 없는 역할입니다");
    }
    String action = role.roleClass().equals("승인 전용") ? "P-APPROVER-GRANT" : "P-GRANT";
    permissions.require(current, action, projectId);
    AuthorizationPort.GrantBasis basis =
        permissions.delegationBasis(current, role.id(), grant.scopeKind(), projectId);
    if (basis == null) {
      audit.denied(current.organizationId(), current.accountId(), action, "범위_밖");
      throw new MlaaException(ErrorCode.ACTION_NOT_PERMITTED, "내가 줄 수 있는 범위 밖의 역할입니다").audited();
    }
    UUID grantId = Ids.next();
    mapper.insertGrant(
        grantId,
        current.organizationId(),
        accountId,
        role.id(),
        role.version(),
        role.roleClass(),
        grant.scopeKind(),
        projectId,
        current.accountId(),
        basis.id(),
        basis.version());
    audit.allowed(current.organizationId(), current.accountId(), action, grantId);
  }

  @Transactional
  public Linked link(CurrentAccount current, UUID accountId, LinkCreate request) {
    return AuditLog.attempt(
        audit, current, "P-ACCOUNT-LINK", accountId, () -> linkWork(current, accountId, request));
  }

  private Linked linkWork(CurrentAccount current, UUID accountId, LinkCreate request) {
    scope.organization(current.organizationId());
    permissions.require(current, "P-ACCOUNT-LINK", null);
    OrgAccountRow account = mapper.accountForUpdate(accountId);
    if (account == null) {
      throw new MlaaException(ErrorCode.NOT_VISIBLE);
    }
    if (!account.kind().equals("작업") || account.retiredAt() != null) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "이 계정에는 연결할 수 없습니다");
    }
    if (account.linkId() != null) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "이미 사람이 연결된 계정입니다");
    }
    String memberEmail = mapper.memberEmail(request.memberId());
    if (memberEmail == null) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "구성원을 찾을 수 없습니다");
    }
    UUID linkId = Ids.next();
    mapper.insertLink(
        linkId,
        current.organizationId(),
        accountId,
        request.memberId(),
        request.confirmedOutOfBand());
    UUID codeId = Ids.next();
    String code = hasher.randomToken();
    OffsetDateTime expiresAt = OffsetDateTime.now(clock).plus(ACTIVATION_CODE_LIFETIME);
    mapper.insertActivationCode(
        codeId,
        current.organizationId(),
        hasher.plain(code),
        linkId,
        current.accountId(),
        request.memberId(),
        expiresAt);
    audit.allowed(current.organizationId(), current.accountId(), "P-ACCOUNT-LINK", accountId);
    if (Boolean.TRUE.equals(request.sendLinkMail())) {
      // 연결이 실제로 저장된 뒤에만 보낸다 — 되돌려진 연결의 링크가 나가지 않게
      MailPort.Message message =
          new MailPort.Message(
              memberEmail,
              "MLAA 첫 접속 안내",
              "아래 링크에서 첫 접속을 마쳐 주세요(이메일 인증 → 패스키 등록). "
                  + links.activation(code)
                  + " 이 링크는 한 번만 쓸 수 있고 "
                  + ACTIVATION_CODE_LIFETIME.toDays()
                  + "일 뒤에는 쓸 수 없습니다.");
      TransactionSynchronizationManager.registerSynchronization(
          new TransactionSynchronization() {
            @Override
            public void afterCommit() {
              mail.send(message);
            }
          });
    }
    return new Linked(linkId, codeId, code, expiresAt);
  }

  @Transactional(readOnly = true)
  public AccountPage accounts(CurrentAccount current, int page, int size) {
    scope.organization(current.organizationId());
    permissions.require(current, "P-VIEW-META", null);
    int limit = Math.max(1, Math.min(size, MAX_PAGE_SIZE));
    int number = Math.max(1, page);
    List<GrantRow> grants = mapper.grants(null);
    List<AccountItem> items =
        mapper.accounts(limit, (number - 1) * limit).stream()
            .map(row ->
                new AccountItem(
                    row.id(),
                    row.kind(),
                    display(row),
                    row.linkId() != null,
                    row.memberId(),
                    row.memberName(),
                    emailState(row),
                    row.emailVerifiedAt(),
                    grants.stream()
                        .filter(g -> g.accountId().equals(row.id()) && !g.revoked())
                        .map(g ->
                            new RoleLine(g.roleId(), g.roleName(), g.scopeKind(), g.projectId()))
                        .toList()))
            .toList();
    return new AccountPage(items, mapper.countAccounts(), number, limit);
  }

  @Transactional(readOnly = true)
  public AccountDetail account(CurrentAccount current, UUID accountId) {
    return AuditLog.attempt(
        audit, current, "P-VIEW-META", accountId, () -> accountWork(current, accountId));
  }

  private AccountDetail accountWork(CurrentAccount current, UUID accountId) {
    scope.organization(current.organizationId());
    permissions.require(current, "P-VIEW-META", null);
    OrgAccountRow row = mapper.account(accountId);
    if (row == null) {
      throw new MlaaException(ErrorCode.NOT_VISIBLE);
    }
    return new AccountDetail(
        row.id(),
        row.kind(),
        display(row),
        row.linkId() != null,
        row.memberId(),
        row.memberName(),
        emailState(row),
        row.emailVerifiedAt(),
        row.retiredAt(),
        row.email(),
        row.phone(),
        List.of(),
        mapper.grants(accountId).stream()
            .map(g ->
                new GrantLine(
                    g.id(),
                    g.roleId(),
                    g.roleName(),
                    g.scopeKind(),
                    g.projectId(),
                    g.revoked() ? "회수됨" : "유효"))
            .toList(),
        row.issuerId());
  }

  private static String display(OrgAccountRow row) {
    String name = row.memberName();
    return name == null ? "연결 없음 · " + row.kind() : name + " · " + row.kind();
  }

  private static @org.jspecify.annotations.Nullable String emailState(OrgAccountRow row) {
    if (row.memberId() == null) {
      return null;
    }
    return row.emailVerifiedAt() == null ? "미인증" : "인증됨";
  }
}
