package dev.mlaa.alm.planning.api;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonProperty;
import dev.mlaa.alm.planning.api.WorkDtos.RecordRef;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** 결정 요청(판단 항목)의 읽기 · 답 · 닫기 형식 — 없는 칸은 보내지 않는다. */
public final class DecisionRequestDtos {

  private DecisionRequestDtos() {}

  /**
   * 목록 한 줄.
   *
   * @param status 보이는 상태(계산) — 열림 · 답함 · 결정됨 · 보류 · 대체 · 취소
   * @param accountId 처음 올린 사람의 계정
   * @param answer 지금 버전에 대한 사람의 답(없으면 보내지 않음)
   * @param uncheckedCount 확인하지 않은 근거 줄 수
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record Item(
      UUID id,
      String no,
      @Nullable String title,
      int version,
      String state,
      @JsonProperty("field_values") Map<String, Object> fieldValues,
      String status,
      @Nullable RecordRef blocks,
      @JsonProperty("acc_id") @Nullable UUID accountId,
      @Nullable Answer answer,
      @JsonProperty("unchecked_count") int uncheckedCount) {}

  /**
   * 한 항목의 답.
   *
   * @param choice 고른 선택지 번호
   * @param sameAsReco 추천과 같았나(추천이 없었으면 보내지 않음)
   * @param byId 답한 계정
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record Answer(
      @JsonProperty("batch_id") UUID batchId,
      @Nullable Integer choice,
      @JsonProperty("same_as_reco") @Nullable Boolean sameAsReco,
      @JsonProperty("by_id") @Nullable UUID byId,
      String at,
      @Nullable String utterance) {}

  /** 목록 한 쪽 */
  public record Page(List<Item> items, int total, int page, int size) {}

  /** 선택 양식 */
  public record Form(List<Group> groups) {}

  /** 묶음 종류와 막는 작업이 같은 물음들 */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record Group(String bundle, @Nullable RecordRef blocks, List<FormItem> items) {}

  /** 양식의 물음 하나 */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record FormItem(
      UUID id,
      int version,
      @Nullable String no,
      String question,
      @Nullable Integer reco,
      @JsonProperty("noreco_reason") @Nullable String norecoReason,
      List<Basis> basis,
      List<Option> options) {}

  /** 근거 한 줄 */
  public record Basis(String text, String mark) {}

  /**
   * 선택지.
   *
   * @param lineId 그 버전 안의 선택지 번호 — 추천과 답이 가리키는 값
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record Option(
      @JsonProperty("line_id") int lineId,
      String name,
      String effect,
      @Nullable String cost,
      @Nullable String follow) {}

  /** 일괄 답 요청 */
  public record Answers(@NotEmpty @Size(max = 100) List<@Valid @NotNull Given> answers) {}

  /** 답 하나 */
  public record Given(
      @JsonProperty("item_id") @NotNull UUID itemId,
      @JsonProperty("item_version") @Min(1) int itemVersion,
      @Nullable @Min(1) Integer choice,
      @Nullable @Size(max = 20000) String utterance) {}

  /** 일괄 답 결과 */
  public record AnswerResult(@JsonProperty("batch_id") UUID batchId, List<Result> results) {}

  /**
   * 항목 하나의 결과.
   *
   * @param result 기록됨 · 거부됨 · 물음이 바뀜 — 다시 보기
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record Result(
      @JsonProperty("item_id") UUID itemId, String result, @Nullable String reason) {}

  /**
   * 닫기와 다시 열기.
   *
   * @param close 보류 · 대체 · 취소, null이면 다시 열기
   * @param closeReason 닫는 까닭(비워도 됨)
   */
  public record Close(
      @Nullable String close,
      @JsonProperty("base_version") @Min(1) int baseVersion,
      @JsonProperty("close_reason") @Nullable @Size(max = 20000) String closeReason) {}
}
