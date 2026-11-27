package dev.mlaa.foundation.account.service;

import dev.mlaa.foundation.account.domain.EmailCode;
import dev.mlaa.foundation.account.dto.EmailCodeRequest;
import dev.mlaa.foundation.account.dto.EmailCodeResponse;
import dev.mlaa.foundation.account.dto.EmailCodeVerifyRequest;
import dev.mlaa.foundation.account.dto.EmailCodeVerifyResponse;
import dev.mlaa.foundation.account.mapper.SignupEmailCodeMapper;
import dev.mlaa.global.common.CodeHasher;
import dev.mlaa.global.common.DbScope;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.Ids;
import dev.mlaa.global.common.MailPort;
import dev.mlaa.global.common.MlaaException;
import java.time.Clock;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.time.temporal.ChronoUnit;
import java.util.HexFormat;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * 가입 전 이메일 인증번호 — 보내기와 확인.
 *
 * <p>번호 · 주소 · 흐름 값은 해시로만 남긴다. 번호는 한 번만 · 짧은 기한 · 틀린 횟수 상한. 가입 문이 닫혔거나 초대가 맞지 않으면 보내지 않지만 답은 같은
 * 모양이다. 인증번호는 주소 확인일 뿐이다 — 이것만으로 로그인하지 못한다.
 */
@Service
public class SignupEmailCodeService {

  /** 정책 값(가설 — 측정 뒤 다시 정함) */
  static final Duration LIFETIME = Duration.ofMinutes(10);

  static final Duration RESEND_AFTER = Duration.ofMinutes(1);
  static final int MAX_TRIES = 5;
  static final int SENDS_PER_SOURCE = 20;
  static final int SENDS_PER_ADDRESS = 5;
  static final int VERIFIES_PER_FLOW = 10;

  private static final String PURPOSE_SIGNUP = "가입";

  private final SignupEmailCodeMapper mapper;
  private final SignupGateService gates;
  private final CodeHasher hasher;
  private final DbScope scope;
  private final MailPort mail;
  private final Clock clock;
  private final TransactionTemplate transaction;

  SignupEmailCodeService(
      SignupEmailCodeMapper mapper,
      SignupGateService gates,
      CodeHasher hasher,
      DbScope scope,
      MailPort mail,
      Clock clock,
      TransactionTemplate transaction) {
    this.mapper = mapper;
    this.gates = gates;
    this.hasher = hasher;
    this.scope = scope;
    this.mail = mail;
    this.clock = clock;
    this.transaction = transaction;
  }

  /** 보낼 것 — 트랜잭션이 끝난 뒤에 메일을 내보낸다 */
  private record Sent(EmailCodeResponse response, MailPort.@Nullable Message message) {}

  public EmailCodeResponse send(EmailCodeRequest request, String source) {
    if (!PURPOSE_SIGNUP.equals(request.purpose())) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "이 용도의 인증번호는 아직 받지 않습니다");
    }
    String email = request.email();
    if (email == null || email.isBlank()) {
      throw new MlaaException(ErrorCode.SCHEMA_VIOLATION, "이메일이 필요합니다");
    }
    String address = email.strip().toLowerCase(Locale.ROOT);
    Sent sent = transaction.execute(status -> issue(address, request.invitationCode(), source));
    if (sent == null) {
      throw new IllegalStateException("인증번호 처리 결과가 없다");
    }
    if (sent.message() != null) {
      mail.send(sent.message());
    }
    return sent.response();
  }

  private Sent issue(String address, @Nullable String invitationCode, String source) {
    OffsetDateTime now = OffsetDateTime.now(clock);
    OffsetDateTime window = now.truncatedTo(ChronoUnit.HOURS);
    // 출발지 제한을 먼저 본다 — 남이 그 주소의 제한을 다 쓰지 못하게 주소 제한은 조용히 보내지 않는 것으로 처리한다
    if (mapper.hit("인증번호 보내기(출발지)", hasher.keyed("rate-source", source), window)
        > SENDS_PER_SOURCE) {
      throw new MlaaException(ErrorCode.RATE_LIMITED);
    }
    boolean addressOver =
        mapper.hit("인증번호 보내기(주소)", hasher.keyed("rate-address", address), window)
            > SENDS_PER_ADDRESS;
    String flowToken = hasher.randomToken();
    EmailCodeResponse response =
        new EmailCodeResponse(flowToken, now.plus(LIFETIME), now.plus(RESEND_AFTER));
    if (addressOver || !mayReceive(invitationCode, now)) {
      return new Sent(response, null);
    }
    byte[] flowHash = hasher.plain(flowToken);
    String code = hasher.randomDigits();
    scope.authLookup(flowHash);
    mapper.insert(
        Ids.next(),
        hasher.keyed("email-address", address),
        codeHash(flowHash, code),
        response.expiresAt(),
        now,
        Ids.next(),
        flowHash);
    return new Sent(
        response,
        new MailPort.Message(
            address,
            "MLAA 가입 인증번호",
            "인증번호는 " + code + " 입니다. " + LIFETIME.toMinutes() + "분 안에 가입 화면에 넣어 주세요."));
  }

  /** 가입 문이 열렸거나, 초대만일 때 유효한 초대를 냈는가 */
  private boolean mayReceive(@Nullable String invitationCode, OffsetDateTime now) {
    String gate = gates.gate();
    if (gate.equals(SignupGateService.OPEN)) {
      return true;
    }
    return gate.equals(SignupGateService.INVITE_ONLY)
        && invitationCode != null
        && !invitationCode.isBlank()
        && mapper.invitationUsable(hasher.plain(invitationCode.strip()), now);
  }

  private byte[] codeHash(byte[] flowHash, String code) {
    return hasher.keyed("email-code", CodeHasher.hex(flowHash) + ":" + code);
  }

  /** 확인의 결과 — 틀린 횟수는 실패여도 남아야 하므로 트랜잭션은 끝내고 밖에서 실패를 알린다 */
  private record Verified(@Nullable UUID id, boolean limited) {}

  public EmailCodeVerifyResponse verify(EmailCodeVerifyRequest request) {
    byte[] flowHash = hasher.plain(request.flowToken());
    Verified result = transaction.execute(status -> check(flowHash, request.code()));
    if (result == null) {
      throw new IllegalStateException("인증번호 확인 결과가 없다");
    }
    if (result.limited()) {
      throw new MlaaException(ErrorCode.RATE_LIMITED);
    }
    if (result.id() == null) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "인증번호가 맞지 않거나 기한이 지났습니다");
    }
    return new EmailCodeVerifyResponse(List.of(result.id()));
  }

  private Verified check(byte[] flowHash, String code) {
    OffsetDateTime now = OffsetDateTime.now(clock);
    // 보내지 않은 흐름에도 같은 상한을 둔다(있는 흐름인지 드러내지 않는다)
    if (mapper.hit("인증번호 확인(흐름)", flowHash, now.truncatedTo(ChronoUnit.HOURS))
        > VERIFIES_PER_FLOW) {
      return new Verified(null, true);
    }
    scope.authLookup(flowHash);
    EmailCode row = mapper.latestForUpdate(flowHash);
    if (row == null
        || row.usedAt() != null
        || !row.expiresAt().isAfter(now)
        || row.tries() >= MAX_TRIES) {
      return new Verified(null, false);
    }
    if (!CodeHasher.same(HexFormat.of().parseHex(row.codeHash()), codeHash(flowHash, code))) {
      mapper.addTry(row.id());
      return new Verified(null, false);
    }
    mapper.markUsed(row.id(), now);
    return new Verified(row.id(), false);
  }
}
