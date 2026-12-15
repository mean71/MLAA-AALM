package dev.mlaa.foundation.account.service;

import dev.mlaa.foundation.account.config.SignupCodeProperties;
import dev.mlaa.foundation.account.domain.ActivationTarget;
import dev.mlaa.foundation.account.domain.EmailCode;
import dev.mlaa.foundation.account.dto.EmailCodeRequest;
import dev.mlaa.foundation.account.dto.EmailCodeResponse;
import dev.mlaa.foundation.account.dto.EmailCodeVerifyRequest;
import dev.mlaa.foundation.account.dto.EmailCodeVerifyResponse;
import dev.mlaa.foundation.account.mapper.SignupEmailCodeMapper;
import dev.mlaa.foundation.audit.api.AuditLog;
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
 * <p>용도는 둘: 가입(조직이 아직 없다)과 활성화(발급자가 전한 활성화 코드로 여는 첫 접속 — 그 구성원의 등록 주소로만 보낸다).
 *
 * <p>번호 · 주소 · 흐름 값은 해시로만 남긴다. 번호는 한 번만 · 짧은 기한 · 틀린 횟수 상한. 가입 문이 닫혔거나 초대가 맞지 않으면 보내지 않지만 답은 같은
 * 모양이다. 인증번호는 주소 확인일 뿐이다 — 이것만으로 로그인하지 못한다.
 *
 * <p>가입 용도는 서비스 전체 하루 상한(운영 제어 「인증번호 하루 상한」)을 실제로 보내는 번호로 센다 — 여러 출발지에서 남의 주소로 번호를 쌓지 못하게. 넘으면 조직 밖
 * 사건을 남기고 그날 남은 시간에는 가입 번호를 보내지 않는다(가입 문은 「초대만」으로 답한다). 활성화 용도는 발급자가 정한 주소로만 가므로 세지 않는다.
 */
@Service
public class SignupEmailCodeService {

  /** 정책 값(가설 — 측정 뒤 다시 정함) */
  static final Duration LIFETIME = Duration.ofMinutes(10);

  /** 인증번호 메일에 늘 싣는 줄 — 다른 사람이 이 주소를 넣었을 때 받는 사람이 할 일 */
  static final String NOT_REQUESTED_NOTICE = "요청하지 않았다면 이 메일을 무시하세요. 인증번호를 넣지 않으면 아무 일도 일어나지 않습니다.";

  static final Duration RESEND_AFTER = Duration.ofMinutes(1);
  static final int MAX_TRIES = 5;
  static final int SENDS_PER_ADDRESS = 5;
  static final int VERIFIES_PER_FLOW = 10;

  private static final String PURPOSE_SIGNUP = "가입";
  private static final String PURPOSE_ACTIVATION = "활성화";

  private final SignupEmailCodeMapper mapper;
  private final SignupGateService gates;
  private final CodeHasher hasher;
  private final DbScope scope;
  private final MailPort mail;
  private final AuditLog audit;
  private final Clock clock;
  private final TransactionTemplate transaction;
  private final SignupCodeProperties limits;

  SignupEmailCodeService(
      SignupEmailCodeMapper mapper,
      SignupGateService gates,
      CodeHasher hasher,
      DbScope scope,
      MailPort mail,
      AuditLog audit,
      Clock clock,
      TransactionTemplate transaction,
      SignupCodeProperties limits) {
    this.limits = limits;
    this.mapper = mapper;
    this.gates = gates;
    this.hasher = hasher;
    this.scope = scope;
    this.mail = mail;
    this.audit = audit;
    this.clock = clock;
    this.transaction = transaction;
  }

  /** 보낼 것 — 트랜잭션이 끝난 뒤에 메일을 내보낸다 */
  private record Sent(EmailCodeResponse response, MailPort.@Nullable Message message) {}

  public EmailCodeResponse send(EmailCodeRequest request, String source) {
    if (PURPOSE_ACTIVATION.equals(request.purpose())) {
      return sendForActivation(request, source);
    }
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
        > limits.sendsPerSource()) {
      throw hourlyLimit(now, window);
    }
    if (gates.codeLimitReachedToday()) {
      throw codeLimitReached();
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
    reserveDailyCode();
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
    return new Sent(response, codeMail(address, "MLAA 가입 인증번호", code, "가입 화면"));
  }

  /**
   * 서비스 전체 하루 상한의 한 자리를 쓴다 — 보낼 번호에만. 넘으면 사건을 따로 된 트랜잭션에 남기고 거부한다(이 트랜잭션이 되돌려져 셈은 상한에 머문다). 값이 없거나
   * 틀리면 보내지 않는다(모르면 열지 않는다).
   */
  private void reserveDailyCode() {
    String value = gates.codeDailyLimit();
    int limit;
    try {
      limit = Integer.parseInt(value == null ? "" : value);
    } catch (NumberFormatException e) {
      throw new MlaaException(ErrorCode.TEMPORARILY_UNAVAILABLE, "인증번호 상한이 준비되지 않았습니다");
    }
    if (limit < 0) {
      throw new MlaaException(ErrorCode.TEMPORARILY_UNAVAILABLE, "인증번호 상한이 준비되지 않았습니다");
    }
    if (mapper.hit("인증번호 보내기(서비스 하루)", hasher.plain("signup-code-daily"), gates.startOfToday())
        > limit) {
      audit.signupCodeLimitReached();
      throw codeLimitReached();
    }
  }

  /** 하루 상한 — 다시 할 수 있는 때는 서비스 날짜가 바뀌는 때 */
  private MlaaException codeLimitReached() {
    return new MlaaException(ErrorCode.RATE_LIMITED, "오늘 가입 인증번호 상한에 닿았습니다")
        .retryAfter(
            Duration.between(OffsetDateTime.now(clock), gates.startOfToday().plusDays(1))
                .toSeconds());
  }

  /** 한 시간 창의 한도 — 다시 할 수 있는 때는 그 창이 끝나는 때 */
  private static MlaaException hourlyLimit(OffsetDateTime now, OffsetDateTime window) {
    return new MlaaException(ErrorCode.RATE_LIMITED)
        .retryAfter(Duration.between(now, window.plusHours(1)).toSeconds());
  }

  /** 첫 접속(활성화): 활성화 코드가 가리키는 구성원의 지금 등록 주소로만 보낸다 */
  private EmailCodeResponse sendForActivation(EmailCodeRequest request, String source) {
    String activationCode = request.activationCode();
    if (activationCode == null || activationCode.isBlank()) {
      throw new MlaaException(ErrorCode.SCHEMA_VIOLATION, "활성화 코드가 필요합니다");
    }
    Sent sent = transaction.execute(status -> issueForActivation(activationCode.strip(), source));
    if (sent == null) {
      throw new IllegalStateException("인증번호 처리 결과가 없다");
    }
    if (sent.message() != null) {
      mail.send(sent.message());
    }
    return sent.response();
  }

  private Sent issueForActivation(String activationCode, String source) {
    OffsetDateTime now = OffsetDateTime.now(clock);
    OffsetDateTime window = now.truncatedTo(ChronoUnit.HOURS);
    String flowToken = hasher.randomToken();
    EmailCodeResponse response =
        new EmailCodeResponse(flowToken, now.plus(LIFETIME), now.plus(RESEND_AFTER));
    byte[] activationHash = hasher.plain(activationCode);
    scope.authLookup(activationHash);
    ActivationTarget target = mapper.activationTarget(activationHash, now);
    if (target == null || !target.usable()) {
      // 가리키는 계정이 없거나 쓸 수 없는 코드는 출발지 한도로 센다 — 코드를 이것저것 넣어 보는 시도를 막는다
      if (mapper.hit("인증번호 보내기(출발지)", hasher.keyed("rate-source", source), window)
          > limits.sendsPerSource()) {
        throw hourlyLimit(now, window);
      }
      return new Sent(response, null);
    }
    // 계정이 생긴 뒤 다시 받기는 출발지가 아니라 계정별로 센다 — 같은 장소의 여러 구성원이 서로의 몫을 쓰지 않는다
    if (mapper.hit(
            "인증번호 보내기(계정)", hasher.keyed("rate-account", target.memberId().toString()), window)
        > limits.sendsPerAccount()) {
      throw hourlyLimit(now, window);
    }
    scope.organization(target.organizationId());
    String address = mapper.memberEmail(target.memberId());
    if (address == null
        || mapper.hit("인증번호 보내기(주소)", hasher.keyed("rate-address", address), window)
            > SENDS_PER_ADDRESS) {
      return new Sent(response, null);
    }
    byte[] flowHash = hasher.plain(flowToken);
    String code = hasher.randomDigits();
    mapper.insertForMember(
        Ids.next(),
        target.organizationId(),
        target.memberId(),
        hasher.keyed("email-address", address),
        codeHash(flowHash, code),
        response.expiresAt(),
        now,
        Ids.next(),
        flowHash);
    return new Sent(response, codeMail(address, "MLAA 첫 접속 인증번호", code, "첫 접속 화면"));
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
    Verified result =
        transaction.execute(status -> check(flowHash, request.code(), request.activationCode()));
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

  private Verified check(byte[] flowHash, String code, @Nullable String activationCode) {
    OffsetDateTime now = OffsetDateTime.now(clock);
    // 보내지 않은 흐름에도 같은 상한을 둔다(있는 흐름인지 드러내지 않는다)
    if (mapper.hit("인증번호 확인(흐름)", flowHash, now.truncatedTo(ChronoUnit.HOURS))
        > VERIFIES_PER_FLOW) {
      return new Verified(null, true);
    }
    scope.authLookup(flowHash);
    EmailCode seen = mapper.peek(flowHash);
    UUID organizationId = seen == null ? null : seen.organizationId();
    UUID memberId = seen == null ? null : seen.memberId();
    EmailCode row;
    if (seen != null && organizationId != null && memberId != null) {
      // 활성화: 같은 활성화 코드를 낸 때만, 그 조직 맥락에서 고친다
      if (activationCode == null || !activationMatches(activationCode.strip(), memberId, now)) {
        return new Verified(null, false);
      }
      scope.organization(organizationId);
      row = mapper.byIdForUpdate(seen.id());
    } else {
      row = mapper.latestForUpdate(flowHash);
    }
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
    if (memberId != null) {
      // 보낸 주소가 지금 등록 주소일 때만 인증됨으로 적는다(그 사이 주소가 바뀌었으면 적지 않는다)
      String address = mapper.memberEmail(memberId);
      if (address != null
          && CodeHasher.same(
              HexFormat.of().parseHex(row.addressHash()), hasher.keyed("email-address", address))) {
        mapper.markEmailVerified(memberId, now, hasher.keyed("email-address", address));
      }
    }
    return new Verified(row.id(), false);
  }

  private boolean activationMatches(String activationCode, UUID memberId, OffsetDateTime now) {
    byte[] activationHash = hasher.plain(activationCode);
    scope.authLookup(activationHash);
    ActivationTarget target = mapper.activationTarget(activationHash, now);
    return target != null && target.usable() && target.memberId().equals(memberId);
  }

  /**
   * 인증번호 메일 한 통 — 번호 · 넣는 곳 · 쓸 수 있는 시간, 그리고 요청하지 않은 사람이 받았을 때 할 일.
   *
   * @param address 받는 주소
   * @param subject 제목
   * @param code 인증번호
   * @param where 번호를 넣는 화면 이름
   */
  static MailPort.Message codeMail(String address, String subject, String code, String where) {
    return new MailPort.Message(
        address,
        subject,
        "인증번호는 "
            + code
            + " 입니다. "
            + LIFETIME.toMinutes()
            + "분 안에 "
            + where
            + "에 넣어 주세요.\n\n"
            + NOT_REQUESTED_NOTICE);
  }
}
