package dev.mlaa.foundation.records.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** 기록 연산의 본문 형 */
public final class RecordDtos {

  private RecordDtos() {}

  /**
   * 기록 만들기.
   *
   * @param id 화면이 정한 새 기록 ID(없으면 서버가 만든다)
   * @param kind 종류
   * @param title 제목
   * @param fieldValues 값 묶음(딸린 줄 배열 포함)
   */
  public record RecordCreate(
      @Nullable UUID id,
      @NotBlank String kind,
      @Nullable @Size(max = 500) String title,
      @JsonProperty("field_values") @Nullable Map<String, Object> fieldValues) {}

  /**
   * 기록 고치기 — 새 버전을 만든다.
   *
   * @param baseVersion 화면이 본 버전(지금 버전과 다르면 저장하지 않는다)
   * @param title 제목
   * @param fieldValues 값 묶음(딸린 줄 배열 포함)
   */
  public record RecordUpdate(
      @JsonProperty("base_version") @Min(1) int baseVersion,
      @Nullable @Size(max = 500) String title,
      @JsonProperty("field_values") @Nullable Map<String, Object> fieldValues) {}

  /**
   * 새 줄의 짝 — 화면이 붙인 임시 열쇠와 서버가 매긴 줄 ID.
   *
   * @param array 배열 이름
   * @param clientLineKey 화면의 임시 열쇠
   * @param lineId 줄 ID
   */
  public record LineKey(
      String array,
      @JsonProperty("client_line_key") String clientLineKey,
      @JsonProperty("line_id") int lineId) {}

  /**
   * 저장 결과.
   *
   * @param id 기록
   * @param version 새 버전
   * @param lineKeys 새 줄의 짝
   */
  public record Saved(UUID id, int version, @JsonProperty("line_keys") List<LineKey> lineKeys) {}

  /**
   * 기록 한 건(지금 버전).
   *
   * @param id 기록
   * @param kind 종류
   * @param no 번호
   * @param title 제목
   * @param version 지금 버전
   * @param approvedVersion 승인본 버전
   * @param state 상태(초안 · 승인 · 승인 뒤 고침 — 계산)
   * @param fieldValues 값 묶음(딸린 줄 배열 포함)
   * @param at 그 버전을 넣은 때
   * @param accountId 그 버전을 넣은 계정
   * @param lineCounts 딸린 줄의 수(배열 이름 → 수)
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record RecordView(
      UUID id,
      String kind,
      String no,
      @Nullable String title,
      int version,
      @JsonProperty("approved_version") @Nullable Integer approvedVersion,
      String state,
      @JsonProperty("field_values") Map<String, Object> fieldValues,
      @JsonProperty("record_version_at") OffsetDateTime at,
      @JsonProperty("acc_id") UUID accountId,
      @JsonProperty("line_counts") Map<String, Integer> lineCounts) {
    @JsonProperty("aci_line_count")
    public @Nullable Integer aciLineCount() {
      return lineCounts.get("aci_lines");
    }
  }

  /**
   * 기록 목록.
   *
   * @param items 줄
   * @param total 전체 수
   * @param page 쪽 번호
   * @param size 쪽 크기
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record RecordPage(
      List<RecordView> items, int total, int page, int size, @Nullable Map<String, Integer> gaps) {
    public RecordPage(List<RecordView> items, int total, int page, int size) {
      this(items, total, page, size, null);
    }
  }

  /**
   * 버전 목록의 한 줄.
   *
   * @param ver 버전
   * @param accountId 넣은 계정
   * @param at 넣은 때
   * @param origin 들어온 길
   * @param proposalId 버전을 만든 변경 요청
   * @param importRunId 버전을 만든 가져오기 회차
   * @param approved 승인됐는가
   * @param archived 보관됐는가
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record VersionItem(
      int ver,
      @JsonProperty("acc_id") UUID accountId,
      @JsonProperty("record_version_at") OffsetDateTime at,
      String origin,
      @JsonProperty("proposal_id") @Nullable UUID proposalId,
      @JsonProperty("import_run_id") @Nullable UUID importRunId,
      boolean approved,
      boolean archived) {}

  /**
   * 버전 목록.
   *
   * @param items 줄
   * @param total 전체 수
   * @param page 쪽 번호
   * @param size 쪽 크기
   */
  public record VersionPage(List<VersionItem> items, int total, int page, int size) {}
}
