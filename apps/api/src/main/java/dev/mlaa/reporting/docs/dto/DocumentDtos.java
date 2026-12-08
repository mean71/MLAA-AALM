package dev.mlaa.reporting.docs.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonProperty;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** 문서 보기의 응답 — 양식 하나를 지금 기록에서 그린 것 */
public final class DocumentDtos {

  private DocumentDtos() {}

  /**
   * 칸 경로.
   *
   * @param field 칸
   * @param array 줄 배열 전체를 집계했으면 그 배열
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record FieldPath(@Nullable String field, @Nullable String array) {}

  /**
   * 칸의 원천 — 어느 기록의 어느 버전 어느 칸.
   *
   * @param recordId 기록
   * @param kind 기록 종류
   * @param no 기록 번호
   * @param version 버전
   * @param approved 그 버전이 승인본인가
   * @param path 칸
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record Source(
      @JsonProperty("record_id") UUID recordId,
      String kind,
      String no,
      int version,
      boolean approved,
      @Nullable FieldPath path) {}

  /**
   * 표의 열.
   *
   * @param key 열쇠
   * @param title 열 이름
   */
  public record Column(String key, String title) {}

  /**
   * 표의 줄.
   *
   * @param cells 열 → 값
   * @param sources 열 → 원천들
   * @param emptyReasons 열 → 값이 없는 이유
   */
  public record Row(
      Map<String, String> cells,
      Map<String, List<Source>> sources,
      @JsonProperty("empty_reasons") Map<String, String> emptyReasons) {}

  /**
   * 절 하나.
   *
   * @param id 절
   * @param title 절 제목
   * @param level 깊이
   * @param kind 글 · 표 · 그림
   * @param text 글 절의 본문
   * @param columns 표 절의 열
   * @param rows 표 절의 줄
   * @param nextCursor 표 절의 줄이 더 있으면 다음 쪽 열쇠(없으면 끝)
   * @param notApplicableReason 이 절을 「해당 없음(검토함)」으로 정했으면 그 이유
   * @param textSources 글 절의 원천
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record Section(
      String id,
      String title,
      int level,
      String kind,
      @Nullable String text,
      @Nullable List<Column> columns,
      @Nullable List<Row> rows,
      @JsonProperty("next_cursor") @Nullable String nextCursor,
      @JsonProperty("not_applicable_reason") @Nullable String notApplicableReason,
      @JsonProperty("text_sources") @Nullable List<Source> textSources) {

    /** 해당 없음 이유 · 글 원천이 없는 절 */
    public Section(
        String id,
        String title,
        int level,
        String kind,
        @Nullable String text,
        @Nullable List<Column> columns,
        @Nullable List<Row> rows,
        @Nullable String nextCursor) {
      this(id, title, level, kind, text, columns, rows, nextCursor, null, null);
    }
  }

  /**
   * 문서 보기.
   *
   * @param form 양식(경로의 값 그대로)
   * @param formName 양식 이름
   * @param projectName 프로젝트 이름
   * @param generatedAt 조회 시각
   * @param reviewCopy 승인되지 않은 버전이 하나라도 들었는가 — 참이면 「검토본 — 확정 아님」
   * @param filters 적용한 거르기
   * @param summary 머리의 셈
   * @param sections 절
   * @param publishChecks 발행 전 필수 데이터 검사
   */
  public record DocumentView(
      String form,
      @JsonProperty("form_name") String formName,
      @JsonProperty("project_name") String projectName,
      @JsonProperty("generated_at") OffsetDateTime generatedAt,
      @JsonProperty("review_copy") boolean reviewCopy,
      Map<String, String> filters,
      Map<String, Integer> summary,
      List<Section> sections,
      @JsonProperty("publish_checks") List<Object> publishChecks) {}
}
