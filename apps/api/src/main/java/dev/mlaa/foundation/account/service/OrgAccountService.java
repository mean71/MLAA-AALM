package dev.mlaa.foundation.account.service;

import dev.mlaa.foundation.account.domain.ActivationCodeRow;
import dev.mlaa.foundation.account.domain.EffectiveActionRow;
import dev.mlaa.foundation.account.domain.GrantRow;
import dev.mlaa.foundation.account.domain.IssuedCode;
import dev.mlaa.foundation.account.domain.MemberRef;
import dev.mlaa.foundation.account.domain.OrgAccountRow;
import dev.mlaa.foundation.account.domain.RoleRef;
import dev.mlaa.foundation.account.dto.OrgAccountDtos.AccountCreate;
import dev.mlaa.foundation.account.dto.OrgAccountDtos.AccountDetail;
import dev.mlaa.foundation.account.dto.OrgAccountDtos.AccountItem;
import dev.mlaa.foundation.account.dto.OrgAccountDtos.AccountPage;
import dev.mlaa.foundation.account.dto.OrgAccountDtos.ActionGrant;
import dev.mlaa.foundation.account.dto.OrgAccountDtos.ActionGrantLine;
import dev.mlaa.foundation.account.dto.OrgAccountDtos.ActionSource;
import dev.mlaa.foundation.account.dto.OrgAccountDtos.ActivationCodeItem;
import dev.mlaa.foundation.account.dto.OrgAccountDtos.ActivationCodePage;
import dev.mlaa.foundation.account.dto.OrgAccountDtos.Created;
import dev.mlaa.foundation.account.dto.OrgAccountDtos.EffectiveAction;
import dev.mlaa.foundation.account.dto.OrgAccountDtos.GrantLine;
import dev.mlaa.foundation.account.dto.OrgAccountDtos.LinkCreate;
import dev.mlaa.foundation.account.dto.OrgAccountDtos.Linked;
import dev.mlaa.foundation.account.dto.OrgAccountDtos.MemberCreate;
import dev.mlaa.foundation.account.dto.OrgAccountDtos.MemberItem;
import dev.mlaa.foundation.account.dto.OrgAccountDtos.MemberPage;
import dev.mlaa.foundation.account.dto.OrgAccountDtos.MemberUpdate;
import dev.mlaa.foundation.account.dto.OrgAccountDtos.MembershipLine;
import dev.mlaa.foundation.account.dto.OrgAccountDtos.Resend;
import dev.mlaa.foundation.account.dto.OrgAccountDtos.Resent;
import dev.mlaa.foundation.account.dto.OrgAccountDtos.RoleGrant;
import dev.mlaa.foundation.account.dto.OrgAccountDtos.RoleLine;
import dev.mlaa.foundation.account.mapper.OrgAccountMapper;
import dev.mlaa.foundation.audit.api.AuditLog;
import dev.mlaa.foundation.audit.api.DenyReason;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.DbScope;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.Ids;
import dev.mlaa.global.common.ListConditions;
import dev.mlaa.global.common.MailPort;
import dev.mlaa.global.common.MlaaException;
import dev.mlaa.global.common.PublicLinks;
import dev.mlaa.global.common.RoleScope;
import dev.mlaa.global.port.AuthorizationPort;
import dev.mlaa.global.port.DirectGrantPort;
import dev.mlaa.global.port.LinkCredentialsPort;
import dev.mlaa.global.port.RequestLedgerPort;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/**
 * 조직의 구성원과 업무 계정 — 사람(구성원)과 로그인 주체(계정)는 따로 등록하고 연결로 잇는다.
 *
 * <p>계정은 연결 전에는 아무도 로그인하지 못한다. 연결하면 한 번 쓰는 활성화 코드가 나오고, 받은 사람이 그 코드로 이메일 인증과 패스키 등록을 마쳐야 로그인된다. 소유자
 * 계정은 여기서 만들지도 연결하지도 못한다(가입과 소유권 이전에서만). 지금 소유자 계정은 해제 · 폐기하지 못한다.
 */
@Service
public class OrgAccountService {

  private static final Logger log = LoggerFactory.getLogger(OrgAccountService.class);

  private static final Set<String> ACCOUNT_SORT =
      Set.of("display", "kind", "member_name", "linked", "email_state", "email_verified_at");
  private static final Set<String> CODE_SORT =
      Set.of("delivery", "mail_state", "used_at", "revoked_at", "expires_at");

  private final OrgAccountMapper mapper;
  private final AuthorizationPort permissions;
  private final AuditLog audit;
  private final ActivationCodes codes;
  private final DbScope scope;
  private final MailPort mail;
  private final PublicLinks links;
  private final LinkCredentialsPort credentials;
  private final RequestLedgerPort ledger;
  private final DirectGrantPort directGrants;

  OrgAccountService(
      OrgAccountMapper mapper,
      AuthorizationPort permissions,
      AuditLog audit,
      ActivationCodes codes,
      DbScope scope,
      MailPort mail,
      PublicLinks links,
      LinkCredentialsPort credentials,
      RequestLedgerPort ledger,
      DirectGrantPort directGrants) {
    this.mapper = mapper;
    this.permissions = permissions;
    this.audit = audit;
    this.codes = codes;
    this.scope = scope;
    this.mail = mail;
    this.links = links;
    this.credentials = credentials;
    this.ledger = ledger;
    this.directGrants = directGrants;
  }

  /** 구성원 등록 — 같은 요청 ID로 다시 오면(발급 중 끊겨 다시 누름) 새로 만들지 않고 처음 결과를 준다. 권한은 그때도 지금 판정한다. */
  @Transactional
  public Created createMember(
      CurrentAccount current, MemberCreate request, RequestLedgerPort.@Nullable Key requestKey) {
    return AuditLog.attempt(
        audit,
        current,
        "P-MEMBER-WRITE",
        null,
        () -> {
          scope.organization(current.organizationId());
          Created earlier = ledger.begin(current, requestKey, Created.class);
          if (earlier != null) {
            permissions.require(current, "P-MEMBER-WRITE", null);
            return earlier;
          }
          Created result = createMemberWork(current, request);
          ledger.complete(current, requestKey, result);
          return result;
        });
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
    audit.allowed(current, "P-MEMBER-WRITE", id);
    return new Created(id);
  }

  /** 구성원 고치기 — 이메일을 바꾸면 인증 상태가 미인증으로 돌아간다. 주인 구성원의 이메일은 주인 본인만 바꾼다. */
  @Transactional
  public Created updateMember(CurrentAccount current, UUID memberId, MemberUpdate request) {
    return AuditLog.attempt(
        audit,
        current,
        "P-MEMBER-WRITE",
        memberId,
        () -> updateMemberWork(current, memberId, request));
  }

  private Created updateMemberWork(CurrentAccount current, UUID memberId, MemberUpdate request) {
    scope.organization(current.organizationId());
    permissions.require(current, "P-MEMBER-WRITE", null, memberId);
    mapper.ownerAccountForShare(current.organizationId());
    MemberRef member = mapper.memberForUpdate(memberId);
    if (member == null) {
      throw new MlaaException(ErrorCode.NOT_VISIBLE);
    }
    String email = request.email().strip().toLowerCase(Locale.ROOT);
    boolean emailChanged = !email.equals(member.email());
    if (emailChanged && member.ownerMember()) {
      throw MlaaException.field(ErrorCode.VALUE_CHECK_FAILED, "/email", "주인 본인이 바꿔야 합니다");
    }
    String phone = request.phone();
    mapper.updateMember(
        memberId,
        request.name().strip(),
        email,
        phone == null || phone.isBlank() ? null : phone.strip(),
        emailChanged);
    audit.allowed(current, "P-MEMBER-WRITE", memberId);
    return new Created(memberId);
  }

  /** 업무 계정 발급 — 같은 요청 ID로 다시 오면 계정 · 역할을 다시 만들지 않고 처음 결과를 준다. 권한은 그때도 지금 판정한다. */
  @Transactional
  public Created issueAccount(
      CurrentAccount current, AccountCreate request, RequestLedgerPort.@Nullable Key requestKey) {
    return AuditLog.attempt(
        audit,
        current,
        "P-ACCOUNT-ISSUE",
        null,
        () -> {
          scope.organization(current.organizationId());
          Created earlier = ledger.begin(current, requestKey, Created.class);
          if (earlier != null) {
            permissions.require(current, "P-ACCOUNT-ISSUE", null);
            return earlier;
          }
          Created result = issueAccountWork(current, request);
          ledger.complete(current, requestKey, result);
          return result;
        });
  }

  private Created issueAccountWork(CurrentAccount current, AccountCreate request) {
    scope.organization(current.organizationId());
    permissions.require(current, "P-ACCOUNT-ISSUE", null);
    UUID accountId = Ids.next();
    mapper.insertAccount(accountId, current.organizationId(), current.accountId());
    // 바탕 역할(조직 구성원)은 모든 업무 계정에 붙는다 — 요청에 없으면 서버가 붙이고, 있으면 한 번만
    UUID base = mapper.baseRole();
    if (base != null && request.roleGrants().stream().noneMatch(g -> g.roleId().equals(base))) {
      grant(current, accountId, new RoleGrant(base, "조직", null), "/role_grants");
    }
    for (int i = 0; i < request.roleGrants().size(); i++) {
      grant(current, accountId, request.roleGrants().get(i), "/role_grants/" + i + "/scope_kind");
    }
    // 역할과 따로 계정에 직접 켜는 행위 — 있는 계정에 켜는 것과 같은 검사, 하나라도 밖이면 계정도 만들어지지 않는다
    List<ActionGrant> direct = request.actionGrants() == null ? List.of() : request.actionGrants();
    for (int i = 0; i < direct.size(); i++) {
      ActionGrant wanted = direct.get(i);
      directGrants.grantOnIssue(
          current,
          accountId,
          new DirectGrantPort.Wanted(wanted.actionId(), wanted.scopeKind(), wanted.projectId()),
          "/action_grants/" + i);
    }
    audit.allowed(current, "P-ACCOUNT-ISSUE", accountId);
    return new Created(accountId);
  }

  /** 발급 때 붙이는 역할도 주는 사람의 위임 상한 안뿐이다 */
  private void grant(CurrentAccount current, UUID accountId, RoleGrant grant, String scopeField) {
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
    RoleScope.require(role.scope(), grant.scopeKind(), scopeField);
    // 승인 전용 역할은 같은 패스키를 다시 확인하는 역할 주기로만 준다 — 발급에 붙이면 그 확인 없이 붙는다
    if (role.roleClass().equals("승인 전용")) {
      throw MlaaException.field(
          ErrorCode.VALUE_CHECK_FAILED,
          scopeField.replace("/scope_kind", "/role_id"),
          "승인 전용 역할은 발급 뒤 역할 주기에서 패스키로 확인하고 줍니다");
    }
    String action = "P-GRANT";
    permissions.require(current, action, projectId);
    AuthorizationPort.GrantBasis basis =
        permissions.delegationBasis(current, role.id(), grant.scopeKind(), projectId);
    if (basis == null) {
      audit.denied(current, action, null, DenyReason.OUT_OF_SCOPE);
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
    audit.allowed(current, action, grantId);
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
    requireWithinGrantable(current, accountId, "P-ACCOUNT-LINK", false);
    UUID linkId = Ids.next();
    mapper.insertLink(
        linkId,
        current.organizationId(),
        accountId,
        request.memberId(),
        request.confirmedOutOfBand());
    Resent code =
        issueCode(current, linkId, request.memberId(), memberEmail, request.sendLinkMail());
    audit.allowed(current, "P-ACCOUNT-LINK", accountId);
    return new Linked(linkId, code.activationCodeId(), code.activationCode(), code.expiresAt());
  }

  /**
   * 다시 연결에도 줄 수 있는 범위 상한 — 대상 계정의 유효 할당마다, 연결하는 사람이 그 역할을 그 범위로 줄 수 있어야 한다(발급 때 역할을 붙이는 것과 같은 검사).
   * 밖이면 그 권한을 사람에게 넘겨주는 길이 되므로 거부한다. 계정 폐기와 연결 끊기(줄이는 쪽)에도 같은 검사를 건다 — 대상 계정이 가진 권한을 내가 전부 줄 수 있을
   * 때만 없앤다.
   */
  private void requireWithinGrantable(
      CurrentAccount current, UUID accountId, String action, boolean reducing) {
    // 자기 계정의 권한을 스스로 내려놓는 것은 상한 밖이다
    if (reducing && accountId.equals(current.accountId())) {
      return;
    }
    for (GrantRow grant : mapper.grants(accountId)) {
      if (grant.revoked()) {
        continue;
      }
      // 줄이는 쪽에서는 보관한 역할의 할당을 세지 않는다 — 아무 권한도 주지 않는 할당이다
      if (reducing && mapper.role(grant.roleId()) == null) {
        continue;
      }
      if (permissions.delegationBasis(current, grant.roleId(), grant.scopeKind(), grant.projectId())
          == null) {
        audit.denied(current, action, accountId, DenyReason.OUT_OF_SCOPE);
        throw new MlaaException(ErrorCode.ACTION_NOT_PERMITTED, "내가 줄 수 있는 범위 밖의 권한을 가진 계정입니다")
            .audited();
      }
    }
    // 계정에 직접 켠 행위도 같다 — 연결하는 사람이 모두 켤 수 있어야 한다
    if (!directGrants.allGrantable(current, accountId)) {
      audit.denied(current, action, accountId, DenyReason.OUT_OF_SCOPE);
      throw new MlaaException(ErrorCode.ACTION_NOT_PERMITTED, "내가 줄 수 있는 범위 밖의 권한을 가진 계정입니다")
          .audited();
    }
  }

  /** 새 일회용 활성화 코드 — 원문은 응답에만. 링크 메일은 처리가 커밋된 뒤에만 나간다. */
  private Resent issueCode(
      CurrentAccount current,
      UUID linkId,
      UUID memberId,
      String memberEmail,
      @Nullable Boolean sendLinkMail) {
    boolean mailed = Boolean.TRUE.equals(sendLinkMail);
    IssuedCode issued =
        codes.issue(
            current.organizationId(),
            linkId,
            memberId,
            current.accountId(),
            mailed ? Ids.next() : null);
    if (mailed) {
      // 연결이 실제로 저장된 뒤에만 보낸다 — 되돌려진 연결의 링크가 나가지 않게
      MailPort.Message message =
          new MailPort.Message(
              memberEmail,
              "MLAA 첫 접속 안내",
              "아래 링크에서 첫 접속을 마쳐 주세요(이메일 인증 → 패스키 등록). "
                  + links.activation(issued.code())
                  + " 이 링크는 한 번만 쓸 수 있고 "
                  + ActivationCodes.LIFETIME.toDays()
                  + "일 뒤에는 쓸 수 없습니다.");
      UUID codeId = issued.id();
      TransactionSynchronizationManager.registerSynchronization(
          new TransactionSynchronization() {
            @Override
            public void afterCommit() {
              // 연결과 코드는 이미 저장됐고 코드 원문은 이 응답에만 있다 — 메일 실패로 응답을 깨지 않는다(발급자가 코드를 직접 전할 수 있다)
              try {
                mail.send(message);
              } catch (RuntimeException e) {
                log.warn(
                    "첫 접속 링크 메일을 보내지 못함 — 연결은 저장됨 코드 ID={} 오류={}",
                    codeId,
                    e.getClass().getSimpleName());
              }
            }
          });
    }
    return new Resent(issued.id(), issued.code(), issued.expiresAt());
  }

  /** 연결 해제 — 계정과 역할 할당은 남고, 그 연결의 패스키 · 열린 세션 · 쓰지 않은 활성화 코드가 무효가 된다. */
  @Transactional
  public Created unlink(CurrentAccount current, UUID accountId) {
    return AuditLog.attempt(
        audit, current, "P-ACCOUNT-LINK", accountId, () -> unlinkWork(current, accountId));
  }

  private Created unlinkWork(CurrentAccount current, UUID accountId) {
    scope.organization(current.organizationId());
    permissions.require(current, "P-ACCOUNT-LINK", null, accountId);
    OrgAccountRow account = lockRemovable(current, accountId);
    if (account.linkId() == null) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "연결된 사람이 없는 계정입니다");
    }
    requireWithinGrantable(current, accountId, "P-ACCOUNT-LINK", true);
    cut(account.linkId());
    mapper.bumpAuthzVersion(current.organizationId());
    audit.allowed(current, "P-ACCOUNT-LINK", accountId);
    return new Created(accountId);
  }

  /** 계정 폐기 — 지우지 않고 폐기 시각을 남긴다. 지금 연결이 있으면 같은 처리에서 끊는다. */
  @Transactional
  public Created retire(CurrentAccount current, UUID accountId) {
    return AuditLog.attempt(
        audit, current, "P-ACCOUNT-ISSUE", accountId, () -> retireWork(current, accountId));
  }

  private Created retireWork(CurrentAccount current, UUID accountId) {
    scope.organization(current.organizationId());
    permissions.require(current, "P-ACCOUNT-ISSUE", null, accountId);
    OrgAccountRow account = lockRemovable(current, accountId);
    if (account.retiredAt() != null) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "이미 폐기된 계정입니다");
    }
    requireWithinGrantable(current, accountId, "P-ACCOUNT-ISSUE", true);
    if (account.linkId() != null) {
      cut(account.linkId());
      audit.allowed(current, "P-ACCOUNT-LINK", accountId);
    }
    mapper.retire(accountId);
    mapper.bumpAuthzVersion(current.organizationId());
    audit.allowed(current, "P-ACCOUNT-ISSUE", accountId);
    return new Created(accountId);
  }

  /** 해제 · 폐기 대상 — 조직 줄을 잡은 뒤 다시 읽는다. 지금 소유자 계정은 거부한다. */
  private OrgAccountRow lockRemovable(CurrentAccount current, UUID accountId) {
    UUID owner = mapper.ownerAccountForShare(current.organizationId());
    OrgAccountRow account = mapper.accountForUpdate(accountId);
    if (account == null) {
      throw new MlaaException(ErrorCode.NOT_VISIBLE);
    }
    if (account.id().equals(owner)) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "지금 소유자 계정은 해제하거나 폐기할 수 없습니다");
    }
    return account;
  }

  private void cut(UUID linkId) {
    mapper.unlink(linkId);
    credentials.revoke(linkId);
    mapper.revokeUnusedCodes(linkId);
  }

  @Transactional(readOnly = true)
  public AccountPage accounts(
      CurrentAccount current,
      @Nullable String search,
      @Nullable List<String> filter,
      @Nullable String sort,
      @Nullable String group,
      int page,
      int size) {
    scope.organization(current.organizationId());
    permissions.require(current, "P-VIEW-META", null);
    ListConditions conditions =
        ListConditions.of(search, filter, sort, group, page, size, ACCOUNT_SORT);
    List<GrantRow> grants = mapper.grants(null);
    List<AccountItem> items =
        mapper.accounts(conditions).stream()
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
    return new AccountPage(
        items, mapper.countAccounts(conditions), conditions.page(), conditions.size());
  }

  /** 구성원 목록 — 계정에 이을 사람 고르기. 조직 범위 보기(사용자 목록과 같음) */
  @Transactional(readOnly = true)
  public MemberPage members(CurrentAccount current, @Nullable String search, int page, int size) {
    scope.organization(current.organizationId());
    permissions.require(current, "P-VIEW-META", null);
    String text = search == null || search.isBlank() ? null : search.strip();
    if (page < 1 || !Set.of(25, 50, 100).contains(size) || (text != null && text.length() > 200)) {
      throw new MlaaException(ErrorCode.SCHEMA_VIOLATION, "목록 조건의 값이 맞지 않습니다");
    }
    List<MemberItem> items =
        mapper.members(text, size, (long) (page - 1) * size).stream()
            .map(row ->
                new MemberItem(
                    row.id(), row.name(), row.email(), row.accountId() != null, row.accountId()))
            .toList();
    return new MemberPage(items, mapper.countMembers(text), page, size);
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
    UUID memberId = row.memberId();
    return new AccountDetail(
        row.id(),
        row.kind(),
        display(row),
        row.linkId() != null,
        memberId,
        row.memberName(),
        emailState(row),
        row.emailVerifiedAt(),
        row.retiredAt(),
        row.linkId() == null ? row.unlinkedAt() : null,
        row.email(),
        row.phone(),
        memberId == null
            ? List.of()
            : mapper.memberships(memberId).stream()
                .map(m ->
                    new MembershipLine(
                        m.id(),
                        m.teamId(),
                        m.teamName(),
                        m.memberId(),
                        m.memberName(),
                        m.joinedAt(),
                        m.leftAt()))
                .toList(),
        mapper.grants(accountId).stream()
            .map(g ->
                new GrantLine(
                    g.id(),
                    g.roleId(),
                    g.roleName(),
                    g.scopeKind(),
                    g.projectId(),
                    g.revoked() ? "회수됨" : "유효",
                    g.samePerson(),
                    g.basisGrantId()))
            .toList(),
        effectiveActions(accountId),
        row.issuerId(),
        mapper.actionGrants(accountId).stream()
            .map(d ->
                new ActionGrantLine(
                    d.id(),
                    d.actionId(),
                    d.scopeKind(),
                    d.projectId(),
                    d.state(),
                    d.byId(),
                    d.byName(),
                    d.basisGrantId(),
                    d.at(),
                    d.samePerson()))
            .toList());
  }

  /** 유효 권한 — 행위 · 범위마다 한 줄, 온 곳(역할 할당 · 직접 허용)은 줄 안에 모은다 */
  private List<EffectiveAction> effectiveActions(UUID accountId) {
    Map<List<Object>, EffectiveAction> lines = new LinkedHashMap<>();
    for (EffectiveActionRow row : mapper.effectiveActions(accountId)) {
      lines
          .computeIfAbsent(
              Arrays.asList(row.actionId(), row.scopeKind(), row.projectId()),
              key ->
                  new EffectiveAction(
                      row.actionId(), row.scopeKind(), row.projectId(), new ArrayList<>()))
          .sources()
          .add(new ActionSource(row.source(), row.sourceId(), row.roleId(), row.roleName()));
    }
    return List.copyOf(lines.values());
  }

  /** 그 계정의 활성화 코드 — 연결 발급 권한을 가진 관리자 누구나(발급자 무관). 코드 원문과 해시는 돌려주지 않는다. */
  @Transactional(readOnly = true)
  public ActivationCodePage activationCodes(
      CurrentAccount current,
      UUID accountId,
      @Nullable String search,
      @Nullable List<String> filter,
      @Nullable String sort,
      @Nullable String group,
      int page,
      int size) {
    return AuditLog.attempt(
        audit,
        current,
        "P-ACCOUNT-LINK",
        accountId,
        () -> {
          scope.organization(current.organizationId());
          permissions.require(current, "P-ACCOUNT-LINK", null, accountId);
          if (mapper.account(accountId) == null) {
            throw new MlaaException(ErrorCode.NOT_VISIBLE);
          }
          ListConditions conditions =
              ListConditions.of(search, filter, sort, group, page, size, CODE_SORT);
          List<ActivationCodeItem> items =
              mapper.accountCodes(accountId, conditions).stream()
                  .map(c ->
                      new ActivationCodeItem(
                          c.id(),
                          c.delivery(),
                          c.mailState(),
                          c.usedAt(),
                          c.usedDevice(),
                          c.usedAuthenticatorId(),
                          c.revokedAt(),
                          c.expiresAt()))
                  .toList();
          return new ActivationCodePage(
              items,
              mapper.countAccountCodes(accountId, conditions),
              conditions.page(),
              conditions.size());
        });
  }

  /** 활성화 코드 철회 — 연결 발급 권한(P-ACCOUNT-LINK)을 가진 관리자 누구나(발급한 사람만이 아님), 쓰지 않은 코드만 */
  @Transactional
  public Created revokeCode(CurrentAccount current, UUID codeId) {
    return AuditLog.attempt(
        audit, current, "P-ACCOUNT-LINK", codeId, () -> revokeCodeWork(current, codeId));
  }

  private Created revokeCodeWork(CurrentAccount current, UUID codeId) {
    scope.organization(current.organizationId());
    permissions.require(current, "P-ACCOUNT-LINK", null, codeId);
    ActivationCodeRow code = lockedCode(codeId);
    if (mapper.revokeCode(codeId) == 0) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "이미 쓰였거나 철회된 코드입니다");
    }
    audit.allowed(current, "P-ACCOUNT-LINK", code.id());
    return new Created(codeId);
  }

  /**
   * 활성화 코드 다시 보내기 — 연결 발급 권한(P-ACCOUNT-LINK)을 가진 관리자 누구나(발급한 사람만이 아님). 그 연결의 쓰지 않은 코드를 모두 철회하고 새
   * 코드를 낸다(새 코드의 발급자는 다시 보낸 관리자).
   */
  @Transactional
  public Resent resendCode(CurrentAccount current, UUID codeId, Resend request) {
    return AuditLog.attempt(
        audit, current, "P-ACCOUNT-LINK", codeId, () -> resendWork(current, codeId, request));
  }

  private Resent resendWork(CurrentAccount current, UUID codeId, Resend request) {
    scope.organization(current.organizationId());
    permissions.require(current, "P-ACCOUNT-LINK", null, codeId);
    ActivationCodeRow code = lockedCode(codeId);
    if (!code.origin().equals("연결 발급") || code.accountKind().equals("소유자")) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "이 코드는 다시 보낼 수 없습니다");
    }
    if (code.unlinkedAt() != null) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "해제된 연결의 코드입니다");
    }
    if (mapper.linkHasPasskey(code.linkId())) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "이미 패스키를 등록한 연결입니다");
    }
    String memberEmail = mapper.memberEmail(code.memberId());
    if (memberEmail == null) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "구성원을 찾을 수 없습니다");
    }
    mapper.revokeUnusedCodes(code.linkId());
    Resent resent =
        issueCode(current, code.linkId(), code.memberId(), memberEmail, request.sendLinkMail());
    audit.allowed(current, "P-ACCOUNT-LINK", resent.activationCodeId());
    return resent;
  }

  /** 코드를 잠그고 읽는다 — 없으면 404. 발급한 사람은 가리지 않는다(같은 권한의 관리자 누구나) */
  private ActivationCodeRow lockedCode(UUID codeId) {
    ActivationCodeRow code = mapper.codeForUpdate(codeId);
    if (code == null) {
      throw new MlaaException(ErrorCode.NOT_VISIBLE);
    }
    return code;
  }

  private static String display(OrgAccountRow row) {
    String name = row.memberName();
    return row.linkId() == null || name == null
        ? "연결 없음 · " + row.kind()
        : name + " · " + row.kind();
  }

  private static @Nullable String emailState(OrgAccountRow row) {
    if (row.memberId() == null) {
      return null;
    }
    return row.emailVerifiedAt() == null ? "미인증" : "인증됨";
  }
}
