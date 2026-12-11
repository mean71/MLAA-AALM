package dev.mlaa.alm.design.architecture.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonProperty;
import java.util.List;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** 기술 선택 목록과 꼭 적는 항목의 셈(계산 — 저장하지 않음)의 응답 */
public final class TechStackDtos {

  private TechStackDtos() {}

  /** 꼭 적는 항목의 셈 */
  public record Counts(
      int required,
      int filled,
      @JsonProperty("not_applicable") int notApplicable,
      int missing,
      @JsonProperty("version_missing") int versionMissing) {}

  /**
   * 표준 항목.
   *
   * @param visible 표준 항목 보기에 줄이 나오는가
   * @param required 꼭 적는 항목인가(구분이 필수이거나 따라와서)
   * @param followedBy 따라와서 필수가 됐으면 그 규칙의 이름
   * @param versionRequired 값이 있으면 버전도 적는가
   * @param state 채움 · 해당 없음 · 입력 필요 — 비어 있어도 되는 항목이면 없음
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record Item(
      String id,
      String name,
      String level,
      String why,
      @Nullable List<String> values,
      boolean visible,
      boolean required,
      @JsonProperty("followed_by") @Nullable String followedBy,
      @JsonProperty("version_required") boolean versionRequired,
      @Nullable String state) {}

  /** 묶음 하나 — 입력 필요 · 버전 필요 수와 함께 */
  public record Group(
      String id,
      String name,
      boolean visible,
      int missing,
      @JsonProperty("version_missing") int versionMissing,
      List<Item> items) {}

  /**
   * 이어진 요소.
   *
   * @param linkId 추적 링크
   */
  public record Used(@JsonProperty("link_id") UUID linkId, UUID id, String no, String title) {}

  /**
   * 근거 결정 — 대안 · 이유는 결정 기록의 글을 읽는다.
   *
   * @param endable 이 화면에서 끊을 수 있는 링크인가(기술 선택에서 나간 링크)
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record Basis(
      @JsonProperty("link_id") UUID linkId,
      boolean endable,
      UUID id,
      String no,
      String title,
      @Nullable String context,
      @Nullable String options,
      @Nullable String result) {}

  /** 기술 선택 한 줄(요소 종류 「기술」인 아키텍처 요소의 지금 판) */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record Selection(
      UUID id,
      String no,
      String name,
      @Nullable String description,
      String phase,
      @JsonProperty("std_item") @Nullable String stdItem,
      @JsonProperty("sel_state") String selState,
      @JsonProperty("na_reason") @Nullable String naReason,
      @JsonProperty("app_id") @Nullable UUID appId,
      @Nullable String stage,
      @Nullable String icon,
      @JsonProperty("tech_ver") @Nullable String techVer,
      @Nullable String pin,
      @Nullable String eol,
      @Nullable String license,
      @JsonProperty("version_missing") boolean versionMissing,
      @JsonProperty("used_by") List<Used> usedBy,
      List<Basis> decisions,
      int version,
      boolean approved) {}

  /** 적용 앱 후보(컨테이너) */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record App(UUID id, String no, String title, @Nullable String ckind, int version) {}

  /** 배포 노드에 올라가는 컨테이너 한 짝 */
  public record Placement(
      @JsonProperty("link_id") UUID linkId,
      @JsonProperty("node_id") UUID nodeId,
      @JsonProperty("container_id") UUID containerId) {}

  /** 기술 스택 조회의 응답 */
  public record Stack(
      @JsonProperty("catalog_version") String catalogVersion,
      Counts counts,
      List<Group> groups,
      List<Selection> selections,
      List<App> apps,
      List<Placement> placements) {}
}
