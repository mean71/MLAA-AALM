package dev.mlaa.foundation.account.service;

import dev.mlaa.foundation.account.domain.IssuedCode;
import dev.mlaa.foundation.account.mapper.OrgAccountMapper;
import dev.mlaa.global.common.CodeHasher;
import dev.mlaa.global.common.Ids;
import java.time.Clock;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Component;

/**
 * 연결의 일회용 활성화 코드를 낸다 — 사람이 연결 · 다시 보내기로 낼 때와 설치 명령이 낼 때가 같은 함수다.
 *
 * <p>출처는 늘 「연결 발급」이다. 발급자는 그 처리를 한 계정이고, 설치 명령은 계정이 아니므로 비운다. 원문은 돌려주는 값에만 있고 표에는 해시만 남는다.
 */
@Component
class ActivationCodes {

  /** 정책 값(가설 — 측정 뒤 다시 정함) */
  static final Duration LIFETIME = Duration.ofDays(3);

  private final OrgAccountMapper mapper;
  private final CodeHasher hasher;
  private final Clock clock;

  ActivationCodes(OrgAccountMapper mapper, CodeHasher hasher, Clock clock) {
    this.mapper = mapper;
    this.hasher = hasher;
    this.clock = clock;
  }

  /**
   * 새 코드 한 줄. 부르는 쪽 트랜잭션 · 조직 맥락 안에서.
   *
   * @param issuerId 발급한 계정 — 설치 명령이면 null
   * @param mailIntent 링크 메일을 보낼 때만 발행 의도 ID
   */
  IssuedCode issue(
      UUID organizationId,
      UUID linkId,
      UUID memberId,
      @Nullable UUID issuerId,
      @Nullable UUID mailIntent) {
    UUID codeId = Ids.next();
    String code = hasher.randomToken();
    OffsetDateTime expiresAt = OffsetDateTime.now(clock).plus(LIFETIME);
    mapper.insertActivationCode(
        codeId,
        organizationId,
        hasher.plain(code),
        linkId,
        issuerId,
        memberId,
        expiresAt,
        mailIntent);
    return new IssuedCode(codeId, code, expiresAt);
  }
}
