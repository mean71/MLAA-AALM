package dev.mlaa.alm.planning.api;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonProperty;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** 요구 · 기능 영역 목록의 응답 형 */
public final class RequirementDtos {

  private RequirementDtos() {}

  /**
   * 기능 영역 목록의 한 줄(평면 — 계층 없음).
   *
   * @param id 영역(요구사항 문서)
   * @param no 기록 번호
   * @param title 이름
   * @param version 지금 버전
   * @param state 초안 · 승인 · 폐기(계산)
   * @param approvedVersion 승인본 버전(없으면 빔)
   * @param fieldValues 칸 값
   * @param displayStatus 보이는 상태(저장 상태 + 그 판의 승인 사실)
   * @param common 프로젝트의 공통 기능 영역인가
   * @param requirementCount 이 영역에 직접 속한 요구 수
   * @param directAssignee 영역의 직접 담당 구성원(없으면 빔)
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record AreaItem(
      UUID id,
      String no,
      @Nullable String title,
      int version,
      String state,
      @JsonProperty("approved_version") @Nullable Integer approvedVersion,
      @JsonProperty("field_values") Map<String, Object> fieldValues,
      @JsonProperty("display_status") String displayStatus,
      @JsonProperty("is_common") boolean common,
      @JsonProperty("requirement_count") @Nullable Integer requirementCount,
      @JsonProperty("direct_assignee") @Nullable UUID directAssignee) {}

  /**
   * 기능 영역 목록.
   *
   * @param items 줄
   * @param total 전체 수
   * @param page 쪽
   * @param size 쪽 크기
   */
  public record AreaPage(List<AreaItem> items, int total, int page, int size) {}

  /**
   * 요구 목록의 한 줄 — 기록 한 건에 계산 값 · 담당 · 상위 · 찾은 곳을 더한다.
   *
   * @param derived 계산 값(우선순위 req.moscow 등) — 계산하지 못한 칸은 빔
   * @param directAssignee 직접 담당 구성원(없으면 빔)
   * @param shownAssignee 보이는 담당(없으면 빔)
   * @param parentId 지금 상위 요구(없으면 빔)
   * @param matches 찾기(q)로 일치한 곳 — 찾기가 없으면 빔
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record RequirementItem(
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
      @JsonProperty("line_counts") Map<String, Integer> lineCounts,
      @Nullable String description,
      @JsonProperty("git_link") @Nullable String gitLink,
      Map<String, Object> derived,
      @JsonProperty("direct_assignee") @Nullable UUID directAssignee,
      @JsonProperty("shown_assignee") @Nullable ShownAssignee shownAssignee,
      @JsonProperty("parent_id") @Nullable UUID parentId,
      @Nullable List<Match> matches) {
    @JsonProperty("aci_line_count")
    public @Nullable Integer aciLineCount() {
      return lineCounts.get("aci_lines");
    }
  }

  /**
   * 보이는 담당(계산).
   *
   * @param memberId 담당 구성원
   * @param sourceRecordId 담당을 가져온 기록(자기 자신 또는 소속 기능 영역)
   * @param inherited 물려받음 표지
   */
  public record ShownAssignee(
      @JsonProperty("member_id") UUID memberId,
      @JsonProperty("source_record_id") UUID sourceRecordId,
      boolean inherited) {}

  /**
   * 찾기로 일치한 곳.
   *
   * @param field title · description · aci.text
   * @param lineId 줄이면 줄 ID
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record Match(String field, @JsonProperty("line_id") @Nullable Integer lineId) {}

  /**
   * 요구 목록.
   *
   * @param items 줄
   * @param total 전체 수
   * @param page 쪽 번호
   * @param size 쪽 크기
   * @param gaps 빠진 것 셈
   */
  public record RequirementPage(
      List<RequirementItem> items, int total, int page, int size, Map<String, Integer> gaps) {}
}
