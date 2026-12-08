package dev.mlaa.alm.design.screen.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonProperty;
import dev.mlaa.alm.design.screen.dto.ScreenDrawingDtos.ScreenRef;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** 화면 목록의 응답(계약: ScreenListPage) */
public final class ScreenListDtos {

  private ScreenListDtos() {}

  /** 화면 목록 한 쪽 */
  public record ScreenListPage(List<ScreenListItem> items, int total, int page, int size) {}

  /**
   * 화면 한 줄.
   *
   * @param state 초안 · 승인 · 승인 뒤 고침(계산)
   * @param designRecordId 화면 설계서(없으면 null — 「화면 설계서 유무」 계산)
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record ScreenListItem(
      UUID id,
      String no,
      @Nullable String title,
      @JsonProperty("ext_no") @Nullable String extNo,
      @JsonProperty("page_kind") @Nullable String pageKind,
      @JsonInclude(JsonInclude.Include.ALWAYS) @Nullable ScreenRef parent,
      String state,
      int version,
      @JsonProperty("changed_at") OffsetDateTime changedAt,
      @JsonProperty("design_record_id") @JsonInclude(JsonInclude.Include.ALWAYS)
          @Nullable UUID designRecordId) {}
}
