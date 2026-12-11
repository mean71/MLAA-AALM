package dev.mlaa.foundation.auth.service;

import dev.mlaa.foundation.audit.api.AuditLog;
import dev.mlaa.foundation.auth.config.AgentOAuthProperties;
import dev.mlaa.foundation.auth.domain.AgentCredential;
import dev.mlaa.foundation.auth.domain.LinkedAccount;
import dev.mlaa.foundation.auth.mapper.AgentTokenMapper;
import dev.mlaa.foundation.auth.mapper.PasskeyMapper;
import dev.mlaa.foundation.auth.token.AgentAccess;
import dev.mlaa.global.common.CodeHasher;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.DbScope;
import java.time.Clock;
import java.time.OffsetDateTime;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** 접근 토큰 확인 — 세션 확인과 같은 꼴: 해시에 묶인 인증 범위로 조직을 알고, 조직 맥락을 건 뒤 나머지를 읽는다 */
@Service
public class AgentAccessService implements AgentAccess {

  private final AgentTokenMapper tokens;
  private final PasskeyMapper accounts;
  private final AgentOAuthProperties oauth;
  private final CodeHasher hasher;
  private final AuditLog audit;
  private final DbScope scope;
  private final Clock clock;

  AgentAccessService(
      AgentTokenMapper tokens,
      PasskeyMapper accounts,
      AgentOAuthProperties oauth,
      CodeHasher hasher,
      AuditLog audit,
      DbScope scope,
      Clock clock) {
    this.tokens = tokens;
    this.accounts = accounts;
    this.oauth = oauth;
    this.hasher = hasher;
    this.audit = audit;
    this.scope = scope;
    this.clock = clock;
  }

  @Override
  public String challenge(UUID projectId) {
    return "Bearer resource_metadata=\""
        + oauth.issuer()
        + "/.well-known/oauth-protected-resource/api/mcp/p/"
        + projectId
        + "\", scope=\""
        + AgentGrantService.READ
        + "\"";
  }

  @Override
  @Transactional
  public @Nullable Granted resolve(String accessToken, UUID projectId) {
    byte[] hash = hasher.plain(accessToken);
    scope.authLookup(hash);
    UUID organizationId = tokens.organizationByAccess(hash);
    if (organizationId == null) {
      audit.unknownLoginDenied();
      return null;
    }
    scope.organization(organizationId);
    AgentCredential found = tokens.byAccess(hash);
    OffsetDateTime now = OffsetDateTime.now(clock);
    if (found == null
        || found.revokedAt() != null
        || !found.expiresAt().isAfter(now)
        || !found.projectId().equals(projectId)
        || !found.audience().equals(oauth.audience(projectId))
        || found.organizationSuspendedAt() != null
        || found.organizationClosedAt() != null) {
      refused(organizationId, found);
      return null;
    }
    LinkedAccount account = accounts.linkedAccount(found.linkId());
    if (account == null || !account.usable()) {
      refused(organizationId, found);
      return null;
    }
    return new Granted(
        CurrentAccount.projectConnection(
            account.accountId(),
            organizationId,
            account.linkId(),
            account.memberId(),
            found.connectionId(),
            account.kind()),
        found.writeAllowed());
  }

  /** 알아낸 연결의 거절 — 동의한 계정으로 남긴다. 처리와 따로 커밋된다 */
  private void refused(UUID organizationId, @Nullable AgentCredential found) {
    LinkedAccount account = found == null ? null : accounts.linkedAccount(found.linkId());
    if (found == null || account == null) {
      audit.unknownLoginDenied();
      return;
    }
    audit.denied(
        CurrentAccount.projectConnection(
            account.accountId(),
            organizationId,
            account.linkId(),
            account.memberId(),
            found.connectionId(),
            account.kind()),
        "P-MCP-CONN",
        found.connectionId(),
        null);
  }

  /** 사람 API에 온 접근 토큰 — 알아낸 연결이면 그 연결로, 모르면 로그인 실패로 남긴다 */
  @Transactional
  public void bearerOnHumanApi(String token) {
    byte[] hash = hasher.plain(token);
    scope.authLookup(hash);
    UUID organizationId = tokens.organizationByAccess(hash);
    if (organizationId == null) {
      audit.unknownLoginDenied();
      return;
    }
    scope.organization(organizationId);
    refused(organizationId, tokens.byAccess(hash));
  }
}
