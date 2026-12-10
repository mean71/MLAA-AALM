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

  /** 코드 구조의 요소 한 줄 — 컨테이너 · 공유 코드 · 컴포넌트 · 계층 · 규칙 틀의 지금 판(기록 칸 그대로) */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record StructureElement(
      UUID id,
      String no,
      String title,
      @Nullable String description,
      String kind,
      @JsonProperty("comp_kind") @Nullable String compKind,
      @Nullable String folder,
      @JsonProperty("code_root") @Nullable String codeRoot,
      @Nullable String layout,
      @JsonProperty("frame_id") @Nullable UUID frameId,
      @JsonProperty("frame_ver") @Nullable Integer frameVer,
      @JsonProperty("public") @Nullable String visibility,
      @JsonProperty("required_folder") @Nullable String requiredFolder,
      @JsonProperty("exc_kind") @Nullable String excKind,
      @JsonProperty("exc_rule") @Nullable String excRule,
      @JsonProperty("exc_reason") @Nullable String excReason,
      @JsonProperty("review_on") @Nullable String reviewOn,
      @JsonProperty("allow_state") @Nullable String allowState,
      @JsonProperty("parent_id") @Nullable UUID parentId,
      int version,
      boolean approved) {}

  /** 허용 의존 관계 한 줄 — 아키텍처 관계의 지금 판 */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record StructureRelation(
      UUID id,
      String no,
      @JsonProperty("from_id") UUID fromId,
      @JsonProperty("to_id") UUID toId,
      @Nullable String what,
      @Nullable String dir,
      @Nullable String tech,
      @Nullable String scope,
      @JsonProperty("exc_reason") @Nullable String excReason,
      @JsonProperty("review_on") @Nullable String reviewOn,
      int version) {}

  /** 코드 구조(읽기 — 저장하지 않음) */
  public record Structure(List<StructureElement> elements, List<StructureRelation> relations) {}
}
