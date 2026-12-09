package dev.mlaa.alm.design.architecture.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonProperty;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** 아키텍처 뷰 · 드라이버 조회의 응답 */
public final class ArchitectureDtos {

  private ArchitectureDtos() {}

  /** 이어진 기록 하나 */
  public record Linked(UUID id, String no, String title) {}

  /** 그림의 요소 한 줄 — 아키텍처 요소의 지금 판 */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record Element(
      UUID id,
      String no,
      String title,
      @Nullable String description,
      String kind,
      String phase,
      @Nullable String ckind,
      @Nullable String tech,
      @Nullable String resp,
      @Nullable String spec,
      @Nullable String env,
      @Nullable String provider,
      @JsonProperty("node_kind") @Nullable String nodeKind,
      @JsonProperty("parent_id") @Nullable UUID parentId,
      int version,
      boolean approved) {}

  /**
   * 그림의 관계 한 줄 — 통신 관계. 끝을 그 그림에 보이는 조상으로 올려 같은 짝은 한 줄로 묶는다.
   *
   * @param merged 이 줄로 묶인 관계 기록 수
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record Relation(
      UUID id,
      String no,
      @JsonProperty("from_id") UUID fromId,
      @JsonProperty("to_id") UUID toId,
      @Nullable String what,
      @Nullable String dir,
      @Nullable String tech,
      int version,
      int merged) {}

  /** 아키텍처 뷰 하나(계산 — 저장하지 않음) */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record View(
      String view,
      @Nullable String env,
      List<String> environments,
      List<Element> elements,
      List<Relation> relations) {}

  /** 품질 속성 시나리오 · 제약 한 줄 */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record Driver(
      UUID id,
      String no,
      String title,
      @Nullable String description,
      int version,
      boolean approved,
      @JsonProperty("field_values") Map<String, Object> fieldValues,
      List<Linked> decisions,
      List<Linked> requirements) {}

  /** 아키텍처 기록에 이어진 결정 */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record Decision(
      UUID id,
      String no,
      String title,
      String state,
      @Nullable String date,
      List<Linked> targets) {}

  /** 아키텍처 기록에 이어진 위험 · 기술 부채 */
  public record Risk(UUID id, String no, String title, String kind, List<Linked> targets) {}

  /** 아키텍처 드라이버(계산) */
  public record Drivers(
      List<Driver> scenarios,
      List<Driver> constraints,
      List<Decision> decisions,
      List<Risk> risks) {}
}
