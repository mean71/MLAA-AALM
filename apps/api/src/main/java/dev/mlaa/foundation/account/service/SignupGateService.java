package dev.mlaa.foundation.account.service;

import dev.mlaa.foundation.account.dto.SignupGateResponse;
import dev.mlaa.foundation.account.mapper.SignupGateMapper;
import java.time.Clock;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 가입 문의 지금 상태를 계산한다.
 *
 * <p>운영 제어 「가입 문」의 지금 값이 바탕이다. 값이 없으면 닫힘으로 본다(모르면 열지 않는다). 열림이어도 오늘 「가입 상한 닿음」 사건이 있으면 초대만으로 답한다.
 * 누가 왜 바꿨는지와 가입 수는 내보내지 않는다.
 */
@Service
public class SignupGateService {

  static final String OPEN = "열림";
  static final String INVITE_ONLY = "초대만";
  static final String CLOSED = "닫힘";

  /** 하루의 경계는 서비스의 날짜(한국 시각)로 가른다 */
  private static final ZoneId SERVICE_ZONE = ZoneId.of("Asia/Seoul");

  private final SignupGateMapper mapper;
  private final Clock clock;

  SignupGateService(SignupGateMapper mapper, Clock clock) {
    this.mapper = mapper;
    this.clock = clock;
  }

  @Transactional(readOnly = true)
  public SignupGateResponse current() {
    return new SignupGateResponse(gate(), null);
  }

  /** 지금 가입 문 — 가입 처리도 같은 계산을 쓴다 */
  String gate() {
    String value = mapper.currentValue("가입 문");
    if (value == null || !(value.equals(OPEN) || value.equals(INVITE_ONLY))) {
      return CLOSED;
    }
    if (value.equals(OPEN) && mapper.outsideEventCount("가입 상한 닿음", startOfToday()) > 0) {
      return INVITE_ONLY;
    }
    return value;
  }

  private OffsetDateTime startOfToday() {
    return LocalDate.now(clock.withZone(SERVICE_ZONE))
        .atStartOfDay(SERVICE_ZONE)
        .toOffsetDateTime();
  }
}
