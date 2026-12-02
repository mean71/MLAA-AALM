package dev.mlaa.admin.operator.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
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
   * @param effective 가입이 지금 받는 값 — 오늘 상한에 닿았거나 공개 승인 기록이 없으면 열림도 초대만
   * @param publicApproved 공개 승인 기록이 있는가
   */
  public record Gate(
      String value, String effective, @JsonProperty("public_approved") boolean publicApproved) {}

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
   * 공개 전 관문 한 줄의 정의.
   *
   * @param gate 열쇠
   * @param name 이름
   * @param criterion 통과의 기준
   * @param reducible 날짜 때문에 줄일 수 있는가
   */
  public record GateItem(String gate, String name, String criterion, boolean reducible) {}

  /**
   * 공개 전 관문 한 줄의 결과.
   *
   * @param gate 관문 열쇠
   * @param result 통과 · 줄임 · 해당 없음
   * @param done 줄여서 한 것(줄임일 때)
   * @param risk 남는 위험(줄임일 때)
   * @param owner 책임자(줄임일 때)
   * @param reviewOn 다시 볼 날(줄임일 때 — YYYY-MM-DD)
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record GateResult(
      @NotBlank @Size(max = 40) String gate,
      @NotBlank @Size(max = 10) String result,
      @Nullable @Size(max = 500) String done,
      @Nullable @Size(max = 500) String risk,
      @Nullable @Size(max = 100) String owner,
      @JsonProperty("review_on") @Nullable @Size(max = 10) String reviewOn) {}

  /**
   * 공개 승인 기록.
   *
   * @param id 기록(조직 밖 사건)
   * @param at 남긴 때
   * @param approvedBy 승인한 서비스 관리자 이름 — 모르면 없음
   * @param env 대상 환경
   * @param deployVersion 검증한 배포 버전
   * @param summary 관문 결과 요약
   * @param reason 사유
   * @param gates 관문 줄
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record PublicApproval(
      UUID id,
      OffsetDateTime at,
      @JsonProperty("approved_by") @Nullable String approvedBy,
      String env,
      @JsonProperty("deploy_version") String deployVersion,
      String summary,
      @Nullable String reason,
      List<GateResult> gates) {}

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
   * @param publicApproval 마지막 공개 승인 기록 — 없으면 없음
   * @param history 운영 제어 바꿈 최근 줄(최신 먼저)
   * @param gateChecklist 공개 전 관문 확인 목록
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record ServiceControls(
      Gate gate,
      DailyLimit signup,
      DailyLimit code,
      @JsonProperty("public_approval") @Nullable PublicApproval publicApproval,
      List<HistoryItem> history,
      @JsonProperty("gate_checklist") List<GateItem> gateChecklist) {}

  /**
   * 열림으로 바꿀 때 같은 처리로 남기는 공개 승인.
   *
   * @param deployVersion 검증한 배포 버전
   * @param gates 관문 줄 — 확인 목록의 모든 관문을 한 번씩
   */
  public record PublicApprovalCreate(
      @JsonProperty("deploy_version") @NotBlank @Size(max = 200) String deployVersion,
      @NotNull @Size(max = 40) List<@Valid @NotNull GateResult> gates) {}

  /**
   * 운영 제어 하나 바꾸기.
   *
   * @param baseValue 화면이 본 지금 값 — 다르면 409
   * @param value 새 값
   * @param reason 사유
   * @param approvalId 올리는 바꿈(열기 · 상한 올리기)에 쓰는 승인 — 본인 패스키 다시 확인
   * @param publicApproval 열림으로 바꿀 때만
   */
  public record ServiceControlUpdate(
      @JsonProperty("base_value") @NotBlank @Size(max = 20) String baseValue,
      @NotBlank @Size(max = 20) String value,
      @NotBlank @Size(max = 1000) String reason,
      @JsonProperty("approval_id") @Nullable UUID approvalId,
      @JsonProperty("public_approval") @Nullable @Valid PublicApprovalCreate publicApproval) {}

  /**
   * 바꾼 결과.
   *
   * @param eventId 운영 제어 바꿈 사건
   * @param publicApprovalId 같은 처리로 남긴 공개 승인 기록 — 열림으로 바꿨을 때만
   * @param at 바꾼 때
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record Changed(
      @JsonProperty("event_id") UUID eventId,
      @JsonProperty("public_approval_id") @Nullable UUID publicApprovalId,
      OffsetDateTime at) {}
}
