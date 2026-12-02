package dev.mlaa.foundation.account.api;

import java.util.Collection;
import java.util.Map;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 가입 문의 지금 상태와 오늘의 셈 — 서비스 관리 화면이 읽는다. 가입 처리 · 인증번호 보내기와 같은 계산 · 같은 셈을 쓴다(따로 세지 않는다).
 *
 * <p>부르는 쪽의 트랜잭션 · 조직 맥락 안에서 돈다. 권한 판정은 부르는 쪽이 먼저 한다.
 */
public interface SignupGateApi {

  /**
   * 오늘의 가입 문.
   *
   * @param stored 저장한 가입 문 값(열림 · 초대만 · 닫힘) — 줄이 없으면 null
   * @param effective 가입이 지금 받는 값 — 오늘 상한에 닿았거나 공개 승인 기록이 없으면 열림도 초대만
   * @param publicApproved 공개 승인 기록이 있는가
   * @param signupsToday 오늘(서비스 날짜) 가입이 끝난 수
   * @param signupDailyLimit 하루 가입 상한 — 줄이 없으면 null
   * @param signupLimitReachedToday 오늘 가입 상한에 닿았는가
   * @param codesToday 오늘 보낸 가입 인증번호 수
   * @param codeDailyLimit 인증번호 하루 상한 — 줄이 없으면 null
   * @param codeLimitReachedToday 오늘 인증번호 상한에 닿았는가(그날 남은 시간 동안 보내지 않음)
   */
  record Today(
      @Nullable String stored,
      String effective,
      boolean publicApproved,
      long signupsToday,
      @Nullable String signupDailyLimit,
      boolean signupLimitReachedToday,
      long codesToday,
      @Nullable String codeDailyLimit,
      boolean codeLimitReachedToday) {}

  Today today();

  /** 이 조직의 계정 → 그 계정에 이어진 구성원 이름(이어진 구성원이 없으면 빠진다). 조직 맥락 안에서만 읽힌다 */
  Map<UUID, String> accountNames(Collection<UUID> accountIds);
}
