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
      @JsonProperty("req_count") @Nullable Integer reqCount) {}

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
   * 테이블 하나의 본문 — 제약 · 색인 · API 밖 사용처는 그 기록이 생길 때 찬다(지금은 빈 배열).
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
   * ERD — 테이블 · 관계와 고른 만큼의 컬럼. 저장한 그림 배치가 없으면 layout은 빠진다(자동 배치).
   *
   * @param tables 테이블(주제 영역을 고르면 그 영역의 테이블)
   * @param columns 컬럼(키 · 모두 · 없음)
   * @param relations 관계(고른 영역의 테이블이 부모나 자식인 것 — 이웃 영역의 테이블은 tables에 함께)
   */
  public record Erd(
      List<DesignItem> tables, List<DesignItem> columns, List<DesignItem> relations) {}
}
