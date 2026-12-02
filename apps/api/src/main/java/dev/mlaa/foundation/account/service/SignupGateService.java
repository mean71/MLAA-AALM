package dev.mlaa.foundation.account.service;

import dev.mlaa.foundation.account.api.SignupGateApi;
import dev.mlaa.foundation.account.domain.AccountName;
import dev.mlaa.foundation.account.dto.SignupGateResponse;
import dev.mlaa.foundation.account.mapper.SignupGateMapper;
import dev.mlaa.global.common.CodeHasher;
import java.time.Clock;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * 가입 문의 지금 상태를 계산한다.
 *
 * <p>운영 제어 「가입 문」의 지금 값이 바탕이다. 값이 없으면 닫힘으로 본다(모르면 열지 않는다). 열림이어도 오늘 「가입 상한 닿음」이나 「인증번호 상한 닿음」 사건이
 * 있거나, 공개 승인 기록이 없으면 초대만으로 답한다(공개 가입은 공개 승인 기록이 있을 때만 받는다 — 초대 가입은 그대로). 누가 왜 바꿨는지와 가입 수는 공개 조회로
 * 내보내지 않는다.
 */
@Service
public class SignupGateService implements SignupGateApi {

  static final String OPEN = "열림";
  static final String INVITE_ONLY = "초대만";
  static final String CLOSED = "닫힘";

  /** 그날 서비스 전체의 가입 인증번호가 상한을 넘은 사건 */
  static final String CODE_LIMIT_REACHED = "인증번호 상한 닿음";

  private static final String SIGNUP_LIMIT_REACHED = "가입 상한 닿음";

  /** 공개 가입을 받을 근거 — 가입 문을 열림으로 바꾸는 처리가 같은 처리로 남긴다. 철회하는 길은 아직 없다 */
  private static final String PUBLIC_APPROVAL = "공개 승인";

  /** 사건 수를 처음부터 셀 때의 시작 */
  private static final OffsetDateTime EPOCH =
      OffsetDateTime.of(2000, 1, 1, 0, 0, 0, 0, ZoneOffset.UTC);

  /** 가입 처리의 하루 셈 — 가입 처리와 같은 칸 */
  private static final String SIGNUP_BUCKET = "가입(하루)";

  private static final String SIGNUP_KEY = "signup-daily";

  /** 가입 인증번호의 서비스 전체 하루 셈 — 인증번호 보내기와 같은 칸 */
  private static final String CODE_BUCKET = "인증번호 보내기(서비스 하루)";

  private static final String CODE_KEY = "signup-code-daily";

  /** 하루의 경계는 서비스의 날짜(한국 시각)로 가른다 */
  private static final ZoneId SERVICE_ZONE = ZoneId.of("Asia/Seoul");

  private final SignupGateMapper mapper;
  private final Clock clock;
  private final CodeHasher hasher;

  SignupGateService(SignupGateMapper mapper, Clock clock, CodeHasher hasher) {
    this.mapper = mapper;
    this.clock = clock;
    this.hasher = hasher;
  }

  @Transactional(readOnly = true)
  public SignupGateResponse current() {
    return new SignupGateResponse(gate(), null);
  }

  /** 지금 가입 문 — 가입 처리도 같은 계산을 쓴다 */
  String gate() {
    return effective(mapper.currentValue("가입 문"));
  }

  private String effective(@Nullable String value) {
    if (value == null || !(value.equals(OPEN) || value.equals(INVITE_ONLY))) {
      return CLOSED;
    }
    if (value.equals(OPEN)) {
      OffsetDateTime today = startOfToday();
      if (mapper.outsideEventCount(SIGNUP_LIMIT_REACHED, today) > 0
          || mapper.outsideEventCount(CODE_LIMIT_REACHED, today) > 0
          || !publicApproved()) {
        return INVITE_ONLY;
      }
    }
    return value;
  }

  private boolean publicApproved() {
    return mapper.outsideEventCount(PUBLIC_APPROVAL, EPOCH) > 0;
  }

  @Override
  @Transactional(propagation = Propagation.MANDATORY)
  public Today today() {
    OffsetDateTime today = startOfToday();
    String stored = mapper.currentValue("가입 문");
    return new Today(
        stored,
        effective(stored),
        publicApproved(),
        mapper.windowHits(SIGNUP_BUCKET, hasher.plain(SIGNUP_KEY), today),
        mapper.currentValue("하루 가입 상한"),
        mapper.outsideEventCount(SIGNUP_LIMIT_REACHED, today) > 0,
        mapper.windowHits(CODE_BUCKET, hasher.plain(CODE_KEY), today),
        codeDailyLimit(),
        codeLimitReachedToday());
  }

  @Override
  @Transactional(propagation = Propagation.MANDATORY)
  public Map<UUID, String> accountNames(Collection<UUID> accountIds) {
    Map<UUID, String> names = new LinkedHashMap<>();
    if (accountIds.isEmpty()) {
      return names;
    }
    for (AccountName row : mapper.accountNames(accountIds)) {
      names.putIfAbsent(row.accountId(), row.name());
    }
    return names;
  }

  /** 오늘 가입 인증번호 상한에 이미 닿았는가 — 그날 남은 시간에는 가입 번호를 보내지 않는다 */
  boolean codeLimitReachedToday() {
    return mapper.outsideEventCount(CODE_LIMIT_REACHED, startOfToday()) > 0;
  }

  /** 운영 제어 「인증번호 하루 상한」의 지금 값. 줄이 없으면 null */
  @Nullable String codeDailyLimit() {
    return mapper.currentValue("인증번호 하루 상한");
  }

  /** 서비스 날짜(한국 시각)의 오늘 시작 */
  OffsetDateTime startOfToday() {
    return LocalDate.now(clock.withZone(SERVICE_ZONE))
        .atStartOfDay(SERVICE_ZONE)
        .toOffsetDateTime();
  }
}
