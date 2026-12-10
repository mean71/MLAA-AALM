package dev.mlaa.foundation.auth.service;

import dev.mlaa.foundation.audit.api.AuditLog;
import dev.mlaa.foundation.audit.api.DenyReason;
import dev.mlaa.foundation.auth.config.OpsSessionProperties;
import dev.mlaa.foundation.auth.domain.ActionSource;
import dev.mlaa.foundation.auth.domain.KindAction;
import dev.mlaa.foundation.auth.domain.LinkedAccount;
import dev.mlaa.foundation.auth.domain.MyAccount;
import dev.mlaa.foundation.auth.domain.StoredSession;
import dev.mlaa.foundation.auth.dto.MeRenameDtos;
import dev.mlaa.foundation.auth.dto.MeResponse;
import dev.mlaa.foundation.auth.dto.PermissionsResponse;
import dev.mlaa.foundation.auth.mapper.PasskeyMapper;
import dev.mlaa.foundation.auth.mapper.WebSessionMapper;
import dev.mlaa.global.common.CodeHasher;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.DbScope;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.Ids;
import dev.mlaa.global.common.MlaaException;
import dev.mlaa.global.port.AuthorizationPort;
import dev.mlaa.global.port.ProjectStatePort;
import dev.mlaa.global.port.RequestLedgerPort;
import dev.mlaa.global.port.SessionPort;
import java.time.Clock;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 로그인 세션 — 만들기 · 요청마다 확인 · 끝내기, 그리고 세션의 주인이 읽는 내 계정과 내 유효 권한.
 *
 * <p>세션 값은 긴 난수이고 해시만 저장한다. 요청마다 표에서 읽으므로 끝낸 세션은 다음 요청부터 통하지 않는다. 유효 시간과 쉬는 시간 만료는 조직의 정책 값이다 — 서비스
 * 관리자 계정은 서비스 관리자 세션 상한(설정)과 견주어 짧은 쪽을 쓴다.
 */
@Service
public class WebSessionService implements SessionPort {

  /** 마지막으로 쓴 때는 이만큼 지났을 때만 고쳐 쓴다(요청마다 쓰지 않으려고) */
  private static final Duration TOUCH_EVERY = Duration.ofMinutes(1);

  private final WebSessionMapper sessions;
  private final PasskeyMapper accounts;
  private final AuditLog audit;
  private final CodeHasher hasher;
  private final DbScope scope;
  private final Clock clock;
  private final AuthorizationPort permissions;
  private final ProjectStatePort projects;
  private final OpsSessionProperties opsSession;
  private final RequestLedgerPort ledger;

  /** 계정 종류 — 서비스 관리자 */
  private static final String SERVICE_ADMIN = "서비스 관리자";

  WebSessionService(
      WebSessionMapper sessions,
      PasskeyMapper accounts,
      AuditLog audit,
      CodeHasher hasher,
      DbScope scope,
      Clock clock,
      AuthorizationPort permissions,
      ProjectStatePort projects,
      OpsSessionProperties opsSession,
      RequestLedgerPort ledger) {
    this.sessions = sessions;
    this.accounts = accounts;
    this.audit = audit;
    this.hasher = hasher;
    this.scope = scope;
    this.clock = clock;
    this.permissions = permissions;
    this.projects = projects;
    this.opsSession = opsSession;
    this.ledger = ledger;
  }

  /**
   * 만든 세션.
   *
   * @param token 쿠키에 실을 값(원문 — 여기서만 나간다)
   * @param expiresAt 기한
   * @param idleExpiresAt 쓰지 않으면 끝나는 때
   * @param maxAgeSeconds 쿠키를 둘 길이(초) — 세션 유효 시간
   */
  public record Created(
      String token, OffsetDateTime expiresAt, OffsetDateTime idleExpiresAt, long maxAgeSeconds) {}

  /** 세션 유효 시간(초) — 서비스 관리자 계정은 서비스 관리자 상한과 견주어 짧은 쪽 */
  long sessionSeconds(LinkedAccount account) {
    return account.kind().equals(SERVICE_ADMIN)
        ? Math.min(account.sessionSeconds(), opsSession.max().toSeconds())
        : account.sessionSeconds();
  }

  /** 쉬는 시간 만료(초) — 서비스 관리자 계정은 서비스 관리자 상한과 견주어 짧은 쪽 */
  long idleSeconds(LinkedAccount account) {
    return account.kind().equals(SERVICE_ADMIN)
        ? Math.min(account.idleSeconds(), opsSession.idle().toSeconds())
        : account.idleSeconds();
  }

  /** 로그인에 성공한 계정 연결의 세션을 만든다 — 부른 쪽의 트랜잭션과 조직 맥락 안에서 */
  @Transactional
  Created create(UUID organizationId, LinkedAccount account) {
    OffsetDateTime now = OffsetDateTime.now(clock);
    String token = hasher.randomToken();
    sessions.insert(Ids.next(), organizationId, hasher.plain(token), account.linkId(), now);
    long seconds = sessionSeconds(account);
    return new Created(
        token, now.plusSeconds(seconds), now.plusSeconds(idleSeconds(account)), seconds);
  }

  @Override
  @Transactional
  public Optional<CurrentAccount> resolve(String token) {
    byte[] tokenHash = hasher.plain(token);
    scope.authLookup(tokenHash);
    StoredSession session = sessions.byToken(tokenHash);
    if (session == null || session.revokedAt() != null) {
      return Optional.empty();
    }
    scope.organization(session.organizationId());
    LinkedAccount account = accounts.linkedAccount(session.linkId());
    OffsetDateTime now = OffsetDateTime.now(clock);
    if (account == null
        || !account.usable()
        || !session.startedAt().plusSeconds(sessionSeconds(account)).isAfter(now)
        || !session.lastSeenAt().plusSeconds(idleSeconds(account)).isAfter(now)) {
      return Optional.empty();
    }
    if (session.lastSeenAt().plus(TOUCH_EVERY).isBefore(now)) {
      sessions.touch(session.id(), now);
    }
    return Optional.of(
        CurrentAccount.humanSession(
            account.accountId(),
            session.organizationId(),
            account.linkId(),
            account.memberId(),
            session.id(),
            account.kind()));
  }

  /** 자기 세션을 끝낸다 — 이미 끝난 세션이어도 끝난 것으로 답한다 */
  @Transactional
  public void revoke(CurrentAccount current) {
    scope.organization(current.organizationId());
    UUID sessionId = Objects.requireNonNull(current.sessionId(), "사람 세션");
    sessions.revoke(sessionId, OffsetDateTime.now(clock));
    audit.allowed(current, "P-SELF", sessionId);
  }

  @Transactional(readOnly = true)
  public MeResponse me(CurrentAccount current) {
    scope.organization(current.organizationId());
    MyAccount mine = sessions.me(current.accountId());
    if (mine == null) {
      throw new MlaaException(ErrorCode.NOT_VISIBLE);
    }
    return new MeResponse(
        mine.id(),
        mine.kind(),
        mine.memberName(),
        mine.memberId(),
        mine.email(),
        mine.memberVersion(),
        mine.roleId(),
        mine.roleId() == null ? null : "조직",
        mine.organizationId(),
        mine.organizationName());
  }

  /** 내 표시 이름 고치기(CMD-0019-55) — 본인만, 구성원 버전이 맞을 때만 고치고 버전을 하나 올린다. 같은 요청 번호로 다시 오면 처음 결과를 돌려준다. */
  @Transactional
  public MeRenameDtos.Result rename(
      CurrentAccount current, MeRenameDtos.Request request, RequestLedgerPort.Key key) {
    return AuditLog.attempt(
        audit,
        current,
        "P-SELF",
        current.accountId(),
        () -> {
          scope.organization(current.organizationId());
          MeRenameDtos.Result earlier = ledger.begin(current, key, MeRenameDtos.Result.class);
          if (earlier != null) {
            return earlier;
          }
          String name = request.memberName().strip();
          if (name.isEmpty() || name.length() > 200) {
            throw MlaaException.field(
                ErrorCode.VALUE_CHECK_FAILED, "/member_name", "표시 이름은 1자 이상 200자 이하로 적어 주세요");
          }
          MyAccount mine = sessions.me(current.accountId());
          if (mine == null) {
            throw new MlaaException(ErrorCode.NOT_VISIBLE);
          }
          if (sessions.renameMember(
                  current.organizationId(), current.accountId(), name, request.memberVersion())
              != 1) {
            throw new MlaaException(ErrorCode.VERSION_CONFLICT, "그 사이 다른 바꿈이 있었습니다 — 다시 읽어 주세요");
          }
          audit.allowed(current, "P-SELF", mine.memberId());
          MeRenameDtos.Result result =
              new MeRenameDtos.Result(mine.memberId(), name, request.memberVersion() + 1);
          ledger.complete(current, key, result);
          return result;
        });
  }

  @Transactional(readOnly = true)
  public PermissionsResponse permissions(CurrentAccount current, @Nullable UUID projectId) {
    scope.organization(current.organizationId());
    if (projectId != null
        && (!sessions.projectVisible(projectId)
            || !permissions.allowed(current, "P-VIEW-CONTENT", projectId))) {
      audit.denied(current, "P-SELF", projectId, DenyReason.NOT_VISIBLE);
      throw new MlaaException(ErrorCode.NOT_VISIBLE).audited();
    }
    Map<String, String> kinds = null;
    if (projectId != null) {
      kinds = new LinkedHashMap<>();
      for (KindAction rule : sessions.kindActions(projectId)) {
        kinds.put(rule.kind(), rule.action());
      }
    }
    // 서비스 관리자 계정은 조직 · 프로젝트 범위 할당이 없다 — 범위가 서비스인 할당의 행위로 답한다(메뉴 거르기용)
    boolean service = projectId == null && current.kind().equals(SERVICE_ADMIN);
    Map<String, List<String>> sources = new LinkedHashMap<>();
    for (ActionSource row : sessions.actionSources(current.accountId(), projectId, service)) {
      sources.computeIfAbsent(row.actionId(), action -> new ArrayList<>()).add(row.source());
    }
    return new PermissionsResponse(
        service ? "서비스" : projectId == null ? "조직" : "프로젝트",
        projectId,
        sessions.authzVersion(current.organizationId()),
        sessions.allowedActions(current.accountId(), projectId, service),
        kinds,
        projectId == null ? null : projects.archived(projectId),
        sources);
  }
}
