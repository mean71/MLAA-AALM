package dev.mlaa.alm.design.data.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonProperty;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** 데이터 설계 조회의 응답 — 테이블 목록 · 테이블 하나의 본문 · ERD · 무결성 규칙 */
public final class DataDesignDtos {

  private DataDesignDtos() {}

  /**
   * 기록 한 줄 — 지금 버전.
   *
   * @param state 초안 · 승인 · 승인 뒤 고침(계산)
   * @param description 설명(테이블 목록만)
   * @param columnCount 컬럼 수(테이블 목록만)
   * @param reqCount 이어진 요구 수(테이블 목록만)
   * @param keyRole 키 역할 PK · FK · PK+FK(ERD의 컬럼만, 키가 아니면 빠짐)
   * @param columnPairs 컬럼 짝(ERD의 관계만 — 짝이 없으면 빈 목록)
   * @param pairSource 짝의 출처 「기록」(관계에 적힌 짝) · 「계산」(참조 컬럼에서 계산) — 짝이 없으면 빠짐
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record DesignItem(
      UUID id,
      String no,
      @Nullable String title,
      int version,
      String state,
      @JsonProperty("approved_version") @Nullable Integer approvedVersion,
      @JsonProperty("field_values") Map<String, Object> fieldValues,
      @Nullable String description,
      @JsonProperty("column_count") @Nullable Integer columnCount,
      @JsonProperty("req_count") @Nullable Integer reqCount,
      @JsonProperty("key_role") @Nullable String keyRole,
      @JsonProperty("column_pairs") @Nullable List<PairItem> columnPairs,
      @JsonProperty("pair_source") @Nullable String pairSource) {

    /** 같은 기록에 컬럼 짝을 붙인 것 */
    public DesignItem withPairs(List<PairItem> pairs, @Nullable String source) {
      return new DesignItem(
          id,
          no,
          title,
          version,
          state,
          approvedVersion,
          fieldValues,
          description,
          columnCount,
          reqCount,
          keyRole,
          pairs,
          source);
    }
  }

  /**
   * 관계의 컬럼 짝 한 줄.
   *
   * @param order 차례(0부터)
   * @param parentColumn 부모 쪽 컬럼
   * @param childColumn 자식 쪽 컬럼
   */
  public record PairItem(
      int order,
      @JsonProperty("parent_column") UUID parentColumn,
      @JsonProperty("child_column") UUID childColumn) {}

  /**
   * 목록 한 쪽.
   *
   * @param gaps 빠진 것 셈(공백 칩) — 이름 → 수
   */
  public record DesignPage(
      List<DesignItem> items, int total, int page, int size, Map<String, Integer> gaps) {}

  /**
   * 칸 역조회 한 줄.
   *
   * @param columnId 가리켜진 컬럼
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record Referrer(
      @JsonProperty("column_id") UUID columnId,
      @JsonProperty("from_id") UUID fromId,
      @JsonProperty("from_kind") String fromKind,
      @JsonProperty("from_no") String fromNo,
      @JsonProperty("from_title") @Nullable String fromTitle,
      @JsonProperty("from_field") @Nullable String fromField,
      @JsonProperty("from_line_id") @Nullable Integer fromLineId,
      @JsonProperty("to_version") @Nullable Integer toVersion) {}

  /**
   * 테이블 하나의 본문 — API 밖 사용처는 그 기록이 생길 때 찬다(지금은 빈 배열).
   *
   * @param table 테이블
   * @param columns 이 테이블의 컬럼(컬럼 순서)
   * @param constraints 이 테이블의 제약
   * @param relations 이 테이블이 부모나 자식인 관계
   * @param indexes 이 테이블의 색인
   * @param outsideUses API 밖 사용처
   * @param columnReferrers 칸 역조회
   */
  public record TableDetail(
      DesignItem table,
      List<DesignItem> columns,
      List<DesignItem> constraints,
      List<DesignItem> relations,
      List<DesignItem> indexes,
      @JsonProperty("outside_uses") List<Object> outsideUses,
      @JsonProperty("column_referrers") List<Referrer> columnReferrers) {}

  /**
   * ERD — 테이블 · 관계와 고른 만큼의 컬럼. 배치는 화면이 규칙으로 정한다(위치를 저장하지 않음).
   *
   * @param tables 테이블(주제 영역을 고르면 그 영역의 테이블)
   * @param columns 컬럼(키 = 기본 키 ∪ 외래 키, 테이블마다 기본 키 먼저 · 모두 · 없음) — 컬럼마다 키 역할
   * @param relations 관계(고른 영역의 테이블이 부모나 자식인 것 — 이웃 영역의 테이블은 tables에 함께)
   */
  public record Erd(
      List<DesignItem> tables, List<DesignItem> columns, List<DesignItem> relations) {}
}
