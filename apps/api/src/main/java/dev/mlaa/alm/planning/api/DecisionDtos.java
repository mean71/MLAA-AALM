package dev.mlaa.alm.planning.api;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonProperty;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** 의사결정 기록 목록의 응답 */
public final class DecisionDtos {

  private DecisionDtos() {}

  /**
   * 이어진 기록 하나 — 대체한 · 대체된 결정이나 이어진 요구.
   *
   * @param id 기록
   * @param no 번호
   * @param title 제목
   * @param clause 대상 조항(결정 전체면 null)
   * @param planned 아직 일어나지 않은 대체 — 대체하는 결정에 승인본이 없으면 참, 그 밖은 null
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record Linked(
      UUID id,
      String no,
      @Nullable String title,
      @Nullable String clause,
      @Nullable Boolean planned) {}

  /**
   * 결정 목록 한 줄.
   *
   * @param state 초안 · 승인 · 승인 뒤 고침 · 폐기(계산)
   * @param fieldValues 값 묶음 — 상태 칸은 보이는 상태(제안 · 승인 · 반려 · 폐기)
   * @param superseded 대체 표시(계산)
   * @param replaces 이 결정이 대체한 결정
   * @param replacedBy 이 결정을 대체한 결정
   * @param relatedRequirements 이 결정에서 이어진 요구
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record DecisionItem(
      UUID id,
      String no,
      @Nullable String title,
      int version,
      @JsonProperty("approved_version") @Nullable Integer approvedVersion,
      String state,
      @JsonProperty("field_values") Map<String, Object> fieldValues,
      @Nullable String superseded,
      List<Linked> replaces,
      @JsonProperty("replaced_by") List<Linked> replacedBy,
      @JsonProperty("related_requirements") List<Linked> relatedRequirements) {}

  /** 결정 목록 한 쪽 */
  public record DecisionPage(List<DecisionItem> items, int total, int page, int size) {}
}
