package dev.mlaa.admin.operator.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.Size;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** 서비스 관리 — 가입 문 · 하루 가입 상한 · 인증번호 하루 상한의 본문 형 */
public final class ServiceControlDtos {

  private ServiceControlDtos() {}

  /**
   * 가입 문.
   *
   * @param value 저장한 값(열림 · 초대만 · 닫힘)
   * @param effective 가입이 지금 받는 값 — 오늘 상한에 닿았으면 열림도 초대만
   */
  public record Gate(String value, String effective) {}

  /**
   * 하루 상한 하나와 오늘의 셈.
   *
   * @param limit 하루 상한(지금 값)
   * @param today 오늘(서비스 날짜) 센 수
   * @param reachedToday 오늘 상한에 닿았는가
   */
  public record DailyLimit(
      String limit, long today, @JsonProperty("reached_today") boolean reachedToday) {}

  /**
   * 운영 제어 바꿈 한 줄.
   *
   * @param id 사건
   * @param control 대상 운영 제어
   * @param previous 이전 값 — 처음 값이면 없음
   * @param value 새 값
   * @param reason 사유
   * @param changedBy 처리한 서비스 관리자 이름 — 기본값처럼 서비스가 넣은 줄은 없음
   * @param at 시각
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record HistoryItem(
      UUID id,
      String control,
      @Nullable String previous,
      String value,
      @Nullable String reason,
      @JsonProperty("changed_by") @Nullable String changedBy,
      OffsetDateTime at) {}

  /**
   * 가입 문 화면 한 장.
   *
   * @param gate 가입 문
   * @param signup 하루 가입 상한 · 오늘 가입 수
   * @param code 인증번호 하루 상한 · 오늘 보낸 수
   * @param history 운영 제어 바꿈 최근 줄(최신 먼저)
   */
  public record ServiceControls(
      Gate gate, DailyLimit signup, DailyLimit code, List<HistoryItem> history) {}

  /**
   * 운영 제어 하나 바꾸기.
   *
   * @param baseValue 화면이 본 지금 값 — 다르면 409
   * @param value 새 값
   * @param reason 사유
   * @param approvalId 올리는 바꿈(열기 · 상한 올리기)에 쓰는 승인 — 본인 패스키 다시 확인
   */
  public record ServiceControlUpdate(
      @JsonProperty("base_value") @NotBlank @Size(max = 20) String baseValue,
      @NotBlank @Size(max = 20) String value,
      @NotBlank @Size(max = 1000) String reason,
      @JsonProperty("approval_id") @Nullable UUID approvalId) {}

  /**
   * 바꾼 결과.
   *
   * @param eventId 운영 제어 바꿈 사건
   * @param at 바꾼 때
   */
  public record Changed(@JsonProperty("event_id") UUID eventId, OffsetDateTime at) {}

  /**
   * 묶음의 한 줄 — 운영 제어 하나의 바꿈.
   *
   * @param control 주소의 제어 열쇠(signup-gate · signup-daily-limit · code-daily-limit)
   * @param baseValue 화면이 본 지금 값 — 다르면 409
   * @param value 새 값
   */
  public record ChangeItem(
      @NotBlank @Size(max = 40) String control,
      @JsonProperty("base_value") @NotBlank @Size(max = 20) String baseValue,
      @NotBlank @Size(max = 20) String value) {}

  /**
   * 운영 제어 여럿을 한 처리로 바꾸기 — 전부 바뀌거나 전부 안 바뀐다.
   *
   * @param changes 바꿀 제어(제어마다 한 줄)
   * @param reason 사유 — 줄마다의 사건에 함께 남는다
   * @param approvalId 올리는 바꿈이 한 줄이라도 있을 때 쓰는 승인 하나 — 본인 패스키 다시 확인
   */
  public record ServiceControlsUpdate(
      @NotEmpty @Size(max = 3) List<@Valid ChangeItem> changes,
      @NotBlank @Size(max = 1000) String reason,
      @JsonProperty("approval_id") @Nullable UUID approvalId) {}

  /**
   * 묶음에서 제어 하나가 남긴 사건.
   *
   * @param control 주소의 제어 열쇠
   * @param eventId 운영 제어 바꿈 사건
   */
  public record ChangedEvent(String control, @JsonProperty("event_id") UUID eventId) {}

  /**
   * 묶음으로 바꾼 결과.
   *
   * @param events 제어마다의 사건 — 보낸 차례
   * @param at 바꾼 때
   */
  public record ChangedAll(List<ChangedEvent> events, OffsetDateTime at) {}
}
