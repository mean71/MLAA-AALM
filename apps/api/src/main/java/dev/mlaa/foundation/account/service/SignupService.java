package dev.mlaa.foundation.account.service;

import dev.mlaa.foundation.account.domain.BaseRole;
import dev.mlaa.foundation.account.domain.EmailCode;
import dev.mlaa.foundation.account.dto.LegalDocumentResponse;
import dev.mlaa.foundation.account.dto.SignupRequest;
import dev.mlaa.foundation.account.dto.SignupResponse;
import dev.mlaa.foundation.account.mapper.SignupEmailCodeMapper;
import dev.mlaa.foundation.account.mapper.SignupMapper;
import dev.mlaa.foundation.audit.api.AuditActor;
import dev.mlaa.foundation.audit.api.AuditEntry;
import dev.mlaa.foundation.audit.api.AuditLog;
import dev.mlaa.foundation.group.api.GroupApi;
import dev.mlaa.global.common.CodeHasher;
import dev.mlaa.global.common.DbScope;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.Ids;
import dev.mlaa.global.common.MlaaException;
import java.time.Clock;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.util.HexFormat;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 가입 — 조직 하나와 소유자 계정 하나를 만들고, 가입한 사람을 구성원으로 등록해 연결하고 주인 역할을 붙인다.
 *
 * <p>모두 한 트랜잭션이다. 이메일 인증번호를 맞힌 뒤에만 만든다(맞힌 번호는 한 가입에만 쓰인다). 가입 문 판정은 서비스 전체 잠금 뒤에 다시 읽는다 — 함께 온 가입이
 * 초대 하나를 둘이 쓰지 못한다. 등록 코드와 복구 코드는 원문을 응답에만 싣고 해시만 남긴다.
 */
@Service
public class SignupService {

  /** 정책 값(가설 — 측정 뒤 다시 정함) */
  static final Duration CODE_VALID_AFTER_VERIFY = Duration.ofMinutes(15);

  static final Duration REGISTRATION_CODE_LIFETIME = Duration.ofMinutes(30);

  private static final String ACTION = "P-PREAUTH-SIGNUP";
  private static final String TERMS = "이용약관 동의";
  private static final String PRIVACY = "개인정보 처리방침 고지 확인";
  private static final String AGE = "만 14세 이상 자기 확인";
  private static final String MARKETING = "선택 동의(제품 소식 메일)";
  private static final Map<String, String> BASIS =
      Map.of(TERMS, "동의", PRIVACY, "고지 확인", AGE, "자기 확인", MARKETING, "동의");

  private final SignupMapper mapper;
  private final GroupApi groups;
  private final SignupEmailCodeMapper codes;
  private final SignupGateService gates;
  private final LegalDocumentService documents;
  private final AuditLog audit;
  private final CodeHasher hasher;
  private final DbScope scope;
  private final Clock clock;

  SignupService(
      SignupMapper mapper,
      GroupApi groups,
      SignupEmailCodeMapper codes,
      SignupGateService gates,
      LegalDocumentService documents,
      AuditLog audit,
      CodeHasher hasher,
      DbScope scope,
      Clock clock) {
    this.mapper = mapper;
    this.groups = groups;
    this.codes = codes;
    this.gates = gates;
    this.documents = documents;
    this.audit = audit;
    this.hasher = hasher;
    this.scope = scope;
    this.clock = clock;
  }

  @Transactional
  public SignupResponse signup(SignupRequest request) {
    OffsetDateTime now = OffsetDateTime.now(clock);
    String address = request.email().strip().toLowerCase(Locale.ROOT);
    byte[] addressHash = hasher.keyed("email-address", address);
    int termsVersion = requireConsents(request);

    mapper.lockSignups();
    String gate = gates.gate();
    if (gate.equals(SignupGateService.CLOSED)) {
      throw new MlaaException(ErrorCode.ACTION_NOT_PERMITTED, "지금은 가입을 받지 않습니다");
    }
    if (gate.equals(SignupGateService.INVITE_ONLY)) {
      String invitation = request.invitationCode();
      if (invitation == null
          || invitation.isBlank()
          || mapper.useInvitation(hasher.plain(invitation.strip()), now) != 1) {
        throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "초대 코드를 쓸 수 없습니다");
      }
    }

    UUID organizationId = Ids.next();
    UUID accountId = Ids.next();
    UUID memberId = Ids.next();
    UUID linkId = Ids.next();
    byte[] flowHash = hasher.plain(request.flowToken());
    scope.authLookup(flowHash);
    scope.organization(organizationId);
    requireVerifiedEmail(request, flowHash, addressHash, memberId, now);

    BaseRole ownerRole = mapper.ownerRole();
    if (ownerRole == null) {
      throw new MlaaException(ErrorCode.TEMPORARILY_UNAVAILABLE, "제품 기본 역할이 준비되지 않았습니다");
    }
    reserveDailySlot();
    groups.createForSignup(
        organizationId, request.organizationName().strip(), accountId, addressHash);
    mapper.insertOwnerAccount(accountId, organizationId);
    groups.initializePolicyForSignup(organizationId);
    mapper.insertConfirmPolicies(organizationId);
    mapper.insertMember(
        memberId, organizationId, address, request.displayName().strip(), now, addressHash);
    mapper.insertLink(linkId, organizationId, accountId, memberId);
    mapper.insertOwnerGrant(
        Ids.next(), organizationId, accountId, ownerRole.id(), ownerRole.version());
    insertConsents(request, organizationId, memberId, termsVersion);

    String registrationCode = hasher.randomToken();
    OffsetDateTime registrationExpires = now.plus(REGISTRATION_CODE_LIFETIME);
    mapper.insertRegistrationCode(
        Ids.next(),
        organizationId,
        hasher.plain(registrationCode),
        linkId,
        memberId,
        registrationExpires);
    String recoveryCode = recoveryCode();
    mapper.insertRecoveryCode(
        Ids.next(), organizationId, linkId, hasher.keyed("recovery-code", recoveryCode));
    audit.allowed(
        AuditActor.beforeSession(organizationId, accountId), AuditEntry.of(ACTION, organizationId));
    return new SignupResponse(
        organizationId, accountId, memberId, registrationCode, registrationExpires, recoveryCode);
  }

  private void reserveDailySlot() {
    String value = mapper.dailyLimit();
    int limit;
    try {
      limit = Integer.parseInt(value == null ? "" : value);
    } catch (NumberFormatException e) {
      throw new MlaaException(ErrorCode.TEMPORARILY_UNAVAILABLE, "가입 상한이 준비되지 않았습니다");
    }
    if (limit < 0) {
      throw new MlaaException(ErrorCode.TEMPORARILY_UNAVAILABLE, "가입 상한이 준비되지 않았습니다");
    }
    OffsetDateTime start =
        clock
            .instant()
            .atZone(ZoneId.of("Asia/Seoul"))
            .toLocalDate()
            .atStartOfDay(ZoneId.of("Asia/Seoul"))
            .toOffsetDateTime();
    if (mapper.takeDailySlot(hasher.plain("signup-daily"), start) > limit) {
      audit.signupLimitReached();
      throw new MlaaException(ErrorCode.RATE_LIMITED, "오늘 가입 상한에 닿았습니다")
          .retryAfter(Duration.between(clock.instant(), start.plusDays(1).toInstant()).toSeconds());
    }
  }

  /** 필수 동의가 다 있는지 보고 이용약관의 지금 버전을 돌려준다 */
  private int requireConsents(SignupRequest request) {
    int termsVersion = documents.read("이용약관", null).version();
    boolean terms = false;
    boolean privacy = false;
    for (int i = 0; i < request.consents().size(); i++) {
      SignupRequest.Consent consent = request.consents().get(i);
      if (!BASIS.containsKey(consent.item())
          || !(consent.choice().equals("동의") || consent.choice().equals("거부"))) {
        throw new MlaaException(ErrorCode.SCHEMA_VIOLATION, "동의 항목이 아닙니다");
      }
      boolean agreed = consent.choice().equals("동의");
      // 만 14세 확인 줄이 거부면 가입하지 않는다 — 확인 칸이 참이어도 거부를 동의로 바꿔 적지 않는다
      if (consent.item().equals(AGE) && !agreed) {
        throw MlaaException.field(
            ErrorCode.VALUE_CHECK_FAILED, "/consents/" + i + "/choice", "만 14세 이상만 가입할 수 있습니다");
      }
      if (consent.item().equals(TERMS) && agreed) {
        Integer version = consent.legalVersion();
        if (version != null && version != termsVersion) {
          throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "이용약관이 바뀌었습니다 — 지금 버전에 동의해 주세요");
        }
        terms = true;
      }
      if (consent.item().equals(PRIVACY) && agreed) {
        privacy = true;
      }
    }
    if (!terms || !privacy) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "필수 동의와 고지 확인이 필요합니다");
    }
    return termsVersion;
  }

  /** 맞힌 번호가 용도 가입이고 같은 흐름이며 보낸 주소가 넣은 이메일과 같을 때만 — 한 번호는 한 가입에만 */
  private void requireVerifiedEmail(
      SignupRequest request,
      byte[] flowHash,
      byte[] addressHash,
      UUID memberId,
      OffsetDateTime now) {
    EmailCode code = codes.latestForUpdate(flowHash);
    OffsetDateTime usedAt = code == null ? null : code.usedAt();
    if (code == null
        || usedAt == null
        || !code.id().equals(request.emailCodeId())
        || !code.purpose().equals("가입")
        || code.memberId() != null
        || usedAt.plus(CODE_VALID_AFTER_VERIFY).isBefore(now)
        || !CodeHasher.same(HexFormat.of().parseHex(code.addressHash()), addressHash)
        || mapper.claimEmailCode(code.id(), memberId) != 1) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "이메일 인증을 다시 해 주세요");
    }
  }

  private void insertConsents(
      SignupRequest request, UUID organizationId, UUID memberId, int termsVersion) {
    int privacyVersion = privacyVersion();
    boolean age = false;
    for (SignupRequest.Consent consent : request.consents()) {
      String item = consent.item();
      age = age || item.equals(AGE);
      String kind = null;
      Integer version = null;
      if (item.equals(TERMS)) {
        kind = "이용약관";
        version = termsVersion;
      } else if (item.equals(PRIVACY)) {
        kind = "개인정보 처리방침";
        version = privacyVersion;
      }
      mapper.insertConsent(
          organizationId,
          memberId,
          item,
          kind,
          version,
          String.valueOf(BASIS.get(item)),
          consent.choice());
    }
    // 확인 칸(age_confirmed)이 참인 것은 요청 검증이 이미 보았다 — 확인 줄을 따로 보내지 않은 요청만 그 값으로 남긴다
    if (!age) {
      mapper.insertConsent(organizationId, memberId, AGE, null, null, "자기 확인", "동의");
    }
  }

  private int privacyVersion() {
    LegalDocumentResponse privacy = documents.read("개인정보 처리방침", null);
    return privacy.version();
  }

  /** 사람이 받아 적는 복구 코드 — 네 글자씩 여섯 묶음 */
  private String recoveryCode() {
    String raw = hasher.randomToken().replace("-", "").replace("_", "").toUpperCase(Locale.ROOT);
    StringBuilder code = new StringBuilder();
    for (int i = 0; i < 24; i += 4) {
      if (i > 0) {
        code.append('-');
      }
      code.append(raw, i, i + 4);
    }
    return code.toString();
  }
}
