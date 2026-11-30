package dev.mlaa.foundation.auth.service;

import dev.mlaa.foundation.auth.mapper.WebSessionMapper;
import dev.mlaa.global.port.LinkCredentialsPort;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/** 끊는 연결의 패스키 · 세션 무효 — 부르는 쪽 트랜잭션에 참여한다(연결 해제와 함께 되돌려진다). */
@Service
class LinkCredentialRevoker implements LinkCredentialsPort {

  private final WebSessionMapper sessions;

  LinkCredentialRevoker(WebSessionMapper sessions) {
    this.sessions = sessions;
  }

  @Override
  @Transactional(propagation = Propagation.MANDATORY)
  public Revoked revoke(UUID linkId) {
    int passkeys = sessions.removeLinkPasskeys(linkId);
    int opened = sessions.revokeLink(linkId);
    return new Revoked(passkeys, opened);
  }
}
