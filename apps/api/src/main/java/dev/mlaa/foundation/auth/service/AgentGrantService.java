package dev.mlaa.foundation.auth.service;

import dev.mlaa.foundation.audit.api.AuditActor;
import dev.mlaa.foundation.audit.api.AuditEntry;
import dev.mlaa.foundation.audit.api.AuditLog;
import dev.mlaa.foundation.audit.api.DenyReason;
import dev.mlaa.foundation.auth.config.AgentOAuthProperties;
import dev.mlaa.foundation.auth.domain.AgentClient;
import dev.mlaa.foundation.auth.domain.AgentConnectionRow;
import dev.mlaa.foundation.auth.domain.AgentGrant;
import dev.mlaa.foundation.auth.domain.AgentRequest;
import dev.mlaa.foundation.auth.domain.LinkedAccount;
import dev.mlaa.foundation.auth.dto.AgentConnectionDtos;
import dev.mlaa.foundation.auth.mapper.AgentGrantMapper;
import dev.mlaa.foundation.auth.mapper.PasskeyMapper;
import dev.mlaa.global.common.CodeHasher;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.DbScope;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.Ids;
import dev.mlaa.global.common.MlaaException;
import dev.mlaa.global.port.AuthorizationPort;
import dev.mlaa.global.port.ConfirmationPort;
import dev.mlaa.global.port.RequestLedgerPort;
import java.time.Clock;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.Arrays;
import java.util.Base64;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * 에이전트 연결의 인가 판정 — 인가 요청 저장, 동의 · 거절, 코드 교환, 새로 고침(회전), 철회. 프로토콜 모양(머리 · 오류 응답)은 끝점이 맡고, 여기서는 무엇을
 * 허용하는지만 정한다. 토큰 · 코드 · 인가 요청 ID의 원문은 저장하지도 남기지도 않는다.
 */
@Service
public class AgentGrantService {

  /** 읽기 · 쓰기 범위 낱말 */
  public static final String READ = "mcp:read";

  public static final String WRITE = "mcp:write";

  private static final String ACTION = "P-MCP-CONN";
  private static final String WORK_ACCOUNT = "작업";
  private static final Logger LOG = LoggerFactory.getLogger(AgentGrantService.class);

  private final AgentGrantMapper grants;
  private final PasskeyMapper accounts;
  private final AgentOAuthProperties oauth;
  private final AuthorizationPort permissions;
  private final ConfirmationPort confirmations;
  private final AuditLog audit;
  private final CodeHasher hasher;
  private final DbScope scope;
  private final Clock clock;
  private final RequestLedgerPort ledger;

  AgentGrantService(
      AgentGrantMapper grants,
      PasskeyMapper accounts,
      AgentOAuthProperties oauth,
      AuthorizationPort permissions,
      ConfirmationPort confirmations,
      AuditLog audit,
      CodeHasher hasher,
      DbScope scope,
      Clock clock,
      RequestLedgerPort ledger) {
    this.grants = grants;
    this.accounts = accounts;
    this.oauth = oauth;
    this.permissions = permissions;
    this.confirmations = confirmations;
    this.audit = audit;
    this.hasher = hasher;
    this.scope = scope;
    this.clock = clock;
    this.ledger = ledger;
  }

  /** 미리 등록한 프로그램 — 없으면 null(열린 등록 없음) */
  @Transactional(readOnly = true)
  public @Nullable AgentClient client(@Nullable String clientId) {
    UUID id = uuid(clientId);
    return id == null ? null : grants.client(id);
  }

  /**
   * 끝점의 1분 한도 — 넘으면 거짓. 요청이 거절되어도 셈은 남는다.
   *
   * @param bucket 끝점 · 기준을 가르는 낱말
   */
  @Transactional(propagation = Propagation.REQUIRES_NEW)
  public boolean within(String bucket, String key, int limit) {
    int hits =
        grants.hit(
            bucket,
            hasher.keyed(bucket, key),
            OffsetDateTime.now(clock).truncatedTo(ChronoUnit.MINUTES));
    if (hits == limit + 1) {
      // 창마다 한 번만 남긴다 — 조직을 모르는 요청이라 감사 표에는 자리가 없다. 출발지 · 값은 적지 않는다
      LOG.warn("에이전트 인가 끝점 한도 초과: {}", bucket);
    }
    return hits <= limit;
  }

  /** 검사를 지난 인가 요청을 저장하고 인가 요청 ID(원문은 저장하지 않음)를 돌려준다 */
  @Transactional
  public String open(
      AgentClient client,
      String redirectUri,
      String scopes,
      String resource,
      @Nullable String state,
      String codeChallenge) {
    OffsetDateTime now = OffsetDateTime.now(clock);
    String handle = hasher.randomToken();
    byte[] hash = hasher.plain(handle);
    scope.authLookup(hash);
    grants.purgeRequests(now);
    grants.insertRequest(
        Ids.next(),
        hash,
        client.id(),
        redirectUri,
        scopes,
        resource,
        state,
        codeChallenge,
        now,
        now.plus(oauth.requestTtl()));
    return handle;
  }

  /** 기한이 지난 인가 요청 지우기 */
  @Transactional
  public int purgeExpiredRequests() {
    return grants.purgeRequests(OffsetDateTime.now(clock));
  }

  /** 동의 화면에 보일 것 — 저장한 값만 */
  public record Consent(
      String clientName,
      String redirectUri,
      UUID projectId,
      String projectName,
      boolean writeRequested,
      String defaultName,
      OffsetDateTime expiresAt,
      @Nullable String blocked,
      long idleDays,
      long maxDays) {}

  @Transactional
  public Consent consent(CurrentAccount current, String handle) {
    return AuditLog.attempt(
        audit,
        current,
        ACTION,
        null,
        () -> {
          Pending pending = pending(current, handle);
          AgentRequest request = pending.request();
          return new Consent(
              request.clientName(),
              request.redirectUri(),
              pending.projectId(),
              pending.projectName(),
              words(request.scope()).contains(WRITE),
              defaultName(request.clientName()),
              request.expiresAt(),
              blocked(current, pending.projectId()),
              oauth.idleTtl().toDays(),
              oauth.maxTtl().toDays());
        });
  }

  /**
   * 동의 — 저장한 요청 · 지금 권한 · 패스키 다시 확인(승인)이 모두 맞을 때만 연결을 만들고 인가 코드를 낸다. 동의는 기억하지 않는다.
   *
   * @param approvalId 이 요청에 묶인 승인 — 지문 입력은 request · name · scope_write
   * @return 프로그램으로 돌아갈 주소
   */
  @Transactional
  public String approve(
      CurrentAccount current,
      String handle,
      @Nullable UUID approvalId,
      boolean write,
      String name) {
    return AuditLog.attempt(
        audit,
        current,
        ACTION,
        null,
        () -> {
          Pending pending = pending(current, handle);
          AgentRequest request = pending.request();
          UUID projectId = pending.projectId();
          // 소유자 계정을 책임 계정으로 하는 연결은 만들지 않는다
          if (!WORK_ACCOUNT.equals(current.kind())) {
            throw new MlaaException(ErrorCode.ACTION_NOT_PERMITTED, "작업 계정으로만 에이전트를 연결할 수 있습니다");
          }
          permissions.require(current, ACTION, projectId);
          if (name.isBlank() || name.length() > 40 || name.contains("\n") || name.contains("\r")) {
            throw MlaaException.field(ErrorCode.VALUE_CHECK_FAILED, "/name", "연결 이름은 1~40자입니다");
          }
          if (write && !words(request.scope()).contains(WRITE)) {
            throw MlaaException.field(
                ErrorCode.VALUE_CHECK_FAILED, "/scope_write", "프로그램이 요청하지 않은 범위입니다");
          }
          byte[] handleHash = hasher.plain(handle);
          OffsetDateTime now = OffsetDateTime.now(clock);
          // 한 번만 — 같은 요청의 두 번째 · 동시 동의는 여기서 멈춘다
          if (grants.useRequest(handleHash, current.accountId(), now) != 1) {
            throw new MlaaException(ErrorCode.NOT_VISIBLE);
          }
          confirmations.consume(
              current,
              approvalId,
              new ConfirmationPort.Binding(
                  ACTION,
                  "에이전트 연결",
                  null,
                  1,
                  projectId,
                  Map.of("request", handle, "name", name, "scope_write", write)),
              "agent-consent:" + request.id());
          UUID approval = java.util.Objects.requireNonNull(approvalId);
          UUID connectionId =
              grants.connectionId(current.accountId(), projectId, request.clientId());
          if (connectionId == null) {
            connectionId = Ids.next();
            grants.insertConnection(
                current.organizationId(),
                connectionId,
                request.clientId(),
                current.accountId(),
                projectId,
                name,
                write,
                approval);
          } else {
            // 범위가 바뀌면 앞 동의로 받은 토큰은 더 쓰지 못한다
            if (grants.connectionWrite(connectionId) != write) {
              grants.endCredentials(connectionId);
            }
            grants.reconnect(connectionId, name, write, approval);
          }
          String code = hasher.randomToken();
          grants.insertCode(
              current.organizationId(),
              Ids.next(),
              connectionId,
              approval,
              request.resource(),
              hasher.plain(code),
              request.codeChallenge(),
              request.redirectUri(),
              now.plus(oauth.codeTtl()));
          grants.deleteRequest(handleHash);
          audit.allowed(current, ACTION, connectionId);
          return Redirects.back(
              request.redirectUri(), "code", code, request.state(), oauth.issuer());
        });
  }

  /** 거절 — 요청을 버리고 프로그램에 access_denied를 돌려준다 */
  @Transactional
  public String deny(CurrentAccount current, String handle) {
    return AuditLog.attempt(
        audit,
        current,
        ACTION,
        null,
        () -> {
          AgentRequest request = pending(current, handle).request();
          byte[] handleHash = hasher.plain(handle);
          if (grants.useRequest(handleHash, current.accountId(), OffsetDateTime.now(clock)) != 1) {
            throw new MlaaException(ErrorCode.NOT_VISIBLE);
          }
          grants.deleteRequest(handleHash);
          audit.denied(current, ACTION, null, null);
          return Redirects.back(
              request.redirectUri(), "error", "access_denied", request.state(), oauth.issuer());
        });
  }

  private record Pending(AgentRequest request, UUID projectId, String projectName) {}

  /** 이 계정이 열 수 있는 요청 — 없음 · 지남 · 남의 것 · 볼 수 없는 프로젝트는 모두 같은 「찾을 수 없음」 */
  private Pending pending(CurrentAccount current, String handle) {
    if (!current.human()) {
      throw new MlaaException(ErrorCode.ACTION_NOT_PERMITTED);
    }
    byte[] hash = hasher.plain(handle);
    scope.authLookup(hash);
    AgentRequest request = grants.request(hash, OffsetDateTime.now(clock));
    if (request == null
        || (request.accountId() != null && !request.accountId().equals(current.accountId()))) {
      throw new MlaaException(ErrorCode.NOT_VISIBLE);
    }
    scope.organization(current.organizationId());
    UUID projectId = oauth.projectOf(request.resource());
    String projectName = projectId == null ? null : grants.projectName(projectId);
    if (projectName == null || !permissions.allowed(current, "P-VIEW-CONTENT", projectId)) {
      throw new MlaaException(ErrorCode.NOT_VISIBLE);
    }
    grants.bindRequest(hash, current.accountId());
    return new Pending(request, java.util.Objects.requireNonNull(projectId), projectName);
  }

  /** 낸 토큰 한 쌍 — 응답에만 싣는다 */
  public record Tokens(String access, String refresh, OffsetDateTime expiresAt, boolean write) {
    @Override
    public String toString() {
      return "Tokens[비공개]";
    }
  }

  /** 인가 코드를 토큰으로 — 코드는 한 번만. 두 번째면 그 코드로 낸 토큰을 모두 끝낸다 */
  @Transactional(noRollbackFor = AgentOAuthFailure.class)
  public Tokens exchange(
      UUID clientId,
      String code,
      @Nullable String redirectUri,
      @Nullable String verifier,
      @Nullable String resource) {
    byte[] hash = hasher.plain(code);
    UUID organizationId = organization(hash);
    AgentGrant grant = grants.lockByCode(hash);
    if (grant == null || !grant.clientId().equals(clientId)) {
      throw new AgentOAuthFailure("invalid_grant");
    }
    CurrentAccount actor = actor(organizationId, grant);
    OffsetDateTime now = OffsetDateTime.now(clock);
    if (grant.codeUsedAt() != null) {
      grants.endChain(grant.id());
      reused(actor, grant);
      throw new AgentOAuthFailure("invalid_grant");
    }
    if (actor == null
        || grant.revokedAt() != null
        || grant.codeExpiresAt() == null
        || !grant.codeExpiresAt().isAfter(now)
        || redirectUri == null
        || !redirectUri.equals(grant.redirectUri())
        || !challengeOf(verifier).equals(grant.codeChallenge())) {
      throw new AgentOAuthFailure("invalid_grant");
    }
    if (resource != null && !resource.equals(grant.audience())) {
      throw new AgentOAuthFailure("invalid_target");
    }
    Tokens tokens = issue(grant, now);
    if (grants.exchange(
            grant.id(),
            now,
            hasher.plain(tokens.access()),
            tokens.expiresAt(),
            hasher.plain(tokens.refresh()),
            refreshExpiry(grant, now))
        != 1) {
      throw new AgentOAuthFailure("invalid_grant");
    }
    countIssue(actor, grant);
    return tokens;
  }

  /**
   * 새로 고침 — 쓸 때마다 새 쌍. 바꾼 토큰이 다시 오면 연결 전체를 끊는다. 다만 바로 앞 토큰이 유예 시간 안에 다시 오면 이미 낸 그 쌍을 그대로 돌려준다(응답을
   * 잃은 프로그램).
   */
  @Transactional(noRollbackFor = AgentOAuthFailure.class)
  public Tokens refresh(
      UUID clientId, String refreshToken, Set<String> requested, @Nullable String resource) {
    byte[] hash = hasher.plain(refreshToken);
    UUID organizationId = organization(hash);
    AgentGrant grant = grants.lockByRefresh(hash);
    if (grant == null || !grant.clientId().equals(clientId) || grant.revokedAt() != null) {
      throw new AgentOAuthFailure("invalid_grant");
    }
    if (resource != null && !resource.equals(grant.audience())) {
      throw new AgentOAuthFailure("invalid_target");
    }
    if (!scopes(grant.writeAllowed()).containsAll(requested)) {
      throw new AgentOAuthFailure("invalid_scope");
    }
    CurrentAccount actor = actor(organizationId, grant);
    if (actor == null) {
      throw new AgentOAuthFailure("invalid_grant");
    }
    OffsetDateTime now = OffsetDateTime.now(clock);
    OffsetDateTime rotatedAt = grant.rotatedAt();
    if (rotatedAt != null) {
      Tokens same = again(grant, refreshToken, rotatedAt, now);
      if (same != null) {
        return same;
      }
      grants.endCredentials(grant.connectionId());
      grants.revokeConnection(grant.connectionId());
      reused(actor, grant);
      throw new AgentOAuthFailure("invalid_grant");
    }
    if (grant.refreshExpiresAt() == null || !grant.refreshExpiresAt().isAfter(now)) {
      // 유지 기간이 지남 — 살아 있는 다른 자격이 없으면 연결도 끝난 것이다
      if (!grants.alive(grant.connectionId(), now)
          && grants.revokeConnection(grant.connectionId()) == 1) {
        audit.allowed(actor, ACTION, grant.connectionId());
      }
      throw new AgentOAuthFailure("invalid_grant");
    }
    Tokens tokens = issue(grant, now);
    grants.rotated(grant.id(), now);
    grants.insertRotation(
        organizationId,
        Ids.next(),
        grant,
        hasher.plain(tokens.access()),
        tokens.expiresAt(),
        hasher.plain(tokens.refresh()),
        refreshExpiry(grant, now),
        ReissueSeal.seal(
            refreshToken, tokens.access() + "\n" + tokens.refresh() + "\n" + tokens.expiresAt()));
    countIssue(actor, grant);
    return tokens;
  }

  /** 철회(RFC 7009) — 새로 고침 토큰이면 연결을 끊고, 접근 토큰이면 그 토큰만 끝낸다. 모르는 값 · 남의 값은 아무것도 하지 않는다 */
  @Transactional
  public void revoke(UUID clientId, String token) {
    byte[] hash = hasher.plain(token);
    scope.authLookup(hash);
    UUID organizationId = grants.organizationByHash(hash);
    if (organizationId == null) {
      return;
    }
    scope.organization(organizationId);
    AgentGrant refresh = grants.lockByRefresh(hash);
    if (refresh != null && refresh.clientId().equals(clientId)) {
      grants.endCredentials(refresh.connectionId());
      if (grants.revokeConnection(refresh.connectionId()) == 1) {
        record(organizationId, refresh);
      }
      return;
    }
    AgentGrant access = grants.lockByAccess(hash);
    if (access != null && access.clientId().equals(clientId)) {
      grants.endAccess(access.id());
      record(organizationId, access);
    }
  }

  /** 내가 책임 계정인 이 프로젝트의 연결 */
  @Transactional(readOnly = true)
  public List<AgentConnectionRow> connections(CurrentAccount current, UUID projectId) {
    requirePerson(current, projectId);
    scope.organization(current.organizationId());
    return grants.connectionsOf(current.accountId(), projectId, OffsetDateTime.now(clock));
  }

  /** 연결 끊기 — 로그인 세션만으로 바로. 다음 호출부터 거절한다. 남의 연결은 없는 연결과 같다 */
  @Transactional
  public AgentConnectionDtos.Disconnected disconnect(
      CurrentAccount current, UUID projectId, UUID connectionId, RequestLedgerPort.Key key) {
    requirePerson(current, projectId);
    return AuditLog.attempt(
        audit,
        current,
        ACTION,
        connectionId,
        () -> {
          scope.organization(current.organizationId());
          var earlier = ledger.begin(current, key, AgentConnectionDtos.Disconnected.class);
          if (earlier != null) {
            return earlier;
          }
          if (!grants.owns(connectionId, current.accountId(), projectId)) {
            throw new MlaaException(ErrorCode.NOT_VISIBLE);
          }
          grants.endCredentials(connectionId);
          if (grants.revokeConnection(connectionId) == 1) {
            audit.allowed(current, ACTION, connectionId);
          }
          var result = new AgentConnectionDtos.Disconnected(connectionId);
          ledger.complete(current, key, result);
          return result;
        });
  }

  private void requirePerson(CurrentAccount current, UUID projectId) {
    if (!current.human()) {
      throw new MlaaException(ErrorCode.ACTION_NOT_PERMITTED);
    }
    scope.organization(current.organizationId());
    if (grants.projectName(projectId) == null
        || !permissions.allowed(current, "P-VIEW-CONTENT", projectId)) {
      throw new MlaaException(ErrorCode.NOT_VISIBLE);
    }
    if (!permissions.allowed(current, ACTION, projectId)) {
      throw new MlaaException(ErrorCode.ACTION_NOT_PERMITTED);
    }
  }

  /** 허락할 수 없는 까닭 — 허락할 수 있으면 null */
  private @Nullable String blocked(CurrentAccount current, UUID projectId) {
    if (!WORK_ACCOUNT.equals(current.kind())) {
      return "owner_account";
    }
    return permissions.allowed(current, ACTION, projectId) ? null : "not_permitted";
  }

  private UUID organization(byte[] hash) {
    scope.authLookup(hash);
    UUID organizationId = grants.organizationByHash(hash);
    if (organizationId == null) {
      throw new AgentOAuthFailure("invalid_grant");
    }
    scope.organization(organizationId);
    return organizationId;
  }

  /** 동의한 계정 연결이 지금도 쓸 수 있으면 그 연결 주체 — 아니면 null */
  private @Nullable CurrentAccount actor(UUID organizationId, AgentGrant grant) {
    LinkedAccount account = accounts.linkedAccount(grant.consentLinkId());
    if (account == null
        || !account.usable()
        || !WORK_ACCOUNT.equals(account.kind())
        || grant.organizationSuspendedAt() != null
        || grant.organizationClosedAt() != null) {
      return null;
    }
    return CurrentAccount.projectConnection(
        account.accountId(),
        organizationId,
        account.linkId(),
        account.memberId(),
        grant.connectionId(),
        account.kind());
  }

  private void record(UUID organizationId, AgentGrant grant) {
    CurrentAccount actor = actor(organizationId, grant);
    if (actor != null) {
      audit.allowed(actor, ACTION, grant.connectionId());
    }
  }

  private void reused(@Nullable CurrentAccount actor, AgentGrant grant) {
    if (actor != null) {
      audit.denied(actor, ACTION, grant.connectionId(), DenyReason.REUSE_DETECTED);
    } else {
      LOG.warn("에이전트 자격 재사용: 연결 {}", grant.connectionId());
    }
  }

  /** 발급 · 새로 고침의 감사는 연결마다 하루 한 줄 — 그날의 수는 셈 표에 */
  private void countIssue(CurrentAccount actor, AgentGrant grant) {
    int today =
        grants.hit(
            "agent-issue",
            hasher.keyed("agent-issue", grant.connectionId().toString()),
            OffsetDateTime.now(clock).truncatedTo(ChronoUnit.DAYS));
    if (today == 1) {
      audit.allowed(AuditActor.of(actor), AuditEntry.of(ACTION, grant.connectionId()));
    }
  }

  private Tokens issue(AgentGrant grant, OffsetDateTime now) {
    return new Tokens(
        hasher.randomToken(),
        hasher.randomToken(),
        now.plus(oauth.accessTtl()).truncatedTo(ChronoUnit.MILLIS),
        grant.writeAllowed());
  }

  private OffsetDateTime refreshExpiry(AgentGrant grant, OffsetDateTime now) {
    OffsetDateTime idle = now.plus(oauth.idleTtl());
    OffsetDateTime max = grant.consentAt().plus(oauth.maxTtl());
    return idle.isBefore(max) ? idle : max;
  }

  private @Nullable Tokens again(
      AgentGrant grant, String previous, OffsetDateTime rotatedAt, OffsetDateTime now) {
    if (Duration.between(rotatedAt, now).compareTo(oauth.reuseGrace()) > 0) {
      return null;
    }
    var sealed = grants.sealedSuccessor(grant.id(), now);
    String value = sealed.size() == 1 ? ReissueSeal.open(previous, sealed.get(0)) : null;
    if (value == null) {
      return null;
    }
    String[] parts = value.split("\n", -1);
    return new Tokens(
        parts[0],
        parts[1],
        OffsetDateTime.parse(parts[2], DateTimeFormatter.ISO_OFFSET_DATE_TIME),
        grant.writeAllowed());
  }

  private String challengeOf(@Nullable String verifier) {
    if (verifier == null || !verifier.matches("[A-Za-z0-9._~-]{43,128}")) {
      return "";
    }
    return Base64.getUrlEncoder().withoutPadding().encodeToString(hasher.plain(verifier));
  }

  private String defaultName(String clientName) {
    String name = clientName + " · " + OffsetDateTime.now(clock).toLocalDate();
    return name.length() <= 40 ? name : name.substring(0, 40);
  }

  /** 연결의 범위 낱말 */
  public static Set<String> scopes(boolean write) {
    return write ? new LinkedHashSet<>(Arrays.asList(READ, WRITE)) : Set.of(READ);
  }

  private static Set<String> words(String scopes) {
    return Set.of(scopes.split(" "));
  }

  private static @Nullable UUID uuid(@Nullable String value) {
    if (value == null || value.length() != 36) {
      return null;
    }
    try {
      return UUID.fromString(value);
    } catch (IllegalArgumentException e) {
      return null;
    }
  }
}
