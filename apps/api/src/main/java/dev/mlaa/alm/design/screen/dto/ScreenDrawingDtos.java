package dev.mlaa.alm.design.screen.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonProperty;
import java.util.List;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** 화면 그림 자료의 응답(계약: ScreenDrawingModel) */
public final class ScreenDrawingDtos {

  private ScreenDrawingDtos() {}

  /**
   * 화면 그림 자료 — 그림은 화면이 대응표 · 토큰으로 계산한다(저장하지 않음).
   *
   * @param head 머리
   * @param areas 영역(영역 항목과 그 배치)
   * @param items 구성요소(영역이 아닌 항목)
   * @param basis 그린 근거 버전
   */
  public record ScreenDrawingModel(Head head, List<Area> areas, List<Item> items, Basis basis) {}

  /**
   * 머리.
   *
   * @param parent 부모 화면(없으면 null)
   * @param tabs 함께 그리는 탭
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record Head(
      @JsonProperty("screen_record_id") UUID screenRecordId,
      @JsonProperty("design_record_id") UUID designRecordId,
      String no,
      @Nullable String title,
      @JsonProperty("ext_no") @Nullable String extNo,
      @JsonProperty("page_kind") @Nullable String pageKind,
      @Nullable String purpose,
      @Nullable String done,
      @JsonInclude(JsonInclude.Include.ALWAYS) @Nullable ScreenRef parent,
      List<Tab> tabs) {}

  /** 가리키는 화면 */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record ScreenRef(
      UUID id, String no, @Nullable String title, @JsonProperty("ext_no") @Nullable String extNo) {}

  /** 탭 화면 하나 */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record Tab(
      UUID id,
      String no,
      @Nullable String title,
      @JsonProperty("ext_no") @Nullable String extNo,
      @JsonProperty("design_record_id") @Nullable UUID designRecordId,
      boolean current) {}

  /** 영역 하나 — 배치 줄이 없으면 layout은 null */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record Area(
      @JsonProperty("source_screen_id") UUID sourceScreenId,
      String no,
      String name,
      @Nullable String parent,
      @JsonInclude(JsonInclude.Include.ALWAYS) @Nullable Layout layout) {}

  /** 영역 배치 */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record Layout(
      @Nullable String place,
      @Nullable Integer width,
      @Nullable String shape,
      @Nullable String layout,
      @Nullable String align,
      @Nullable String side) {}

  /** 구성요소 하나 */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record Item(
      @JsonProperty("source_screen_id") UUID sourceScreenId,
      String no,
      String name,
      String kind,
      @Nullable String parent,
      @JsonProperty("ui_type") @Nullable String uiType,
      @Nullable String expr,
      @Nullable String size,
      @Nullable String icon,
      @Nullable Boolean required,
      @JsonProperty("default") @Nullable String defaultValue,
      @Nullable String example,
      @Nullable String options,
      @Nullable String columns,
      @Nullable String meaning) {}

  /** 그린 근거 버전 */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record Basis(
      @JsonProperty("design_version") int designVersion,
      @JsonProperty("approved_version") @Nullable Integer approvedVersion,
      String state) {}
}
