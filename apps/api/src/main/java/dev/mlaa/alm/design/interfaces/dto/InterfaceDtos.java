package dev.mlaa.alm.design.interfaces.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonProperty;
import java.util.List;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** 인터페이스 설계 조회의 응답 — 값은 지금 판, 짝 · 수 · 보이는 상태는 조회 때 계산 */
public final class InterfaceDtos {

  private InterfaceDtos() {}

  /** 이어진 기록 하나 */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record Ref(UUID id, String no, @Nullable String title) {}

  /** 짝지은 경로 하나 */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record PathRef(UUID id, String no, String method, String path) {}

  /** 이름별 수(묶음 · 메서드 · 모듈) — 이름이 없으면 비어 있는 것의 수 */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record Count(@Nullable String id, @Nullable String name, int count) {}

  /** 현황 — 열 때 계산하고 저장하지 않는다 */
  public record InterfaceSummary(
      int queries,
      @JsonProperty("queries_paired") int queriesPaired,
      int apis,
      @JsonProperty("apis_paired") int apisPaired,
      @JsonProperty("apis_with_body") int apisWithBody,
      @JsonProperty("request_fields") int requestFields,
      @JsonProperty("response_fields") int responseFields,
      @JsonProperty("response_fields_without_source") int responseFieldsWithoutSource,
      @JsonProperty("error_codes") int errorCodes,
      @JsonProperty("apis_without_errors") int apisWithoutErrors,
      int external,
      List<Count> tags,
      List<Count> methods,
      List<Count> modules) {}

  /** HTTP 경로(API) 목록 한 줄 */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record OperationItem(
      UUID id,
      String no,
      @Nullable String title,
      int version,
      @JsonProperty("approved_version") @Nullable Integer approvedVersion,
      String state,
      String method,
      String path,
      @Nullable String tag,
      @Nullable String summary,
      @Nullable String perm,
      @Nullable Ref module,
      List<Ref> pairs,
      @JsonProperty("request_fields") int requestFields,
      @JsonProperty("response_fields") int responseFields,
      int errors) {}

  public record OperationPage(List<OperationItem> items, int total, int page, int size) {}

  /** 조회 정의 목록 한 줄 — 짝지은 경로와 함께 */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record QueryItem(
      UUID id,
      String no,
      @Nullable String title,
      int version,
      @JsonProperty("approved_version") @Nullable Integer approvedVersion,
      String state,
      String purpose,
      @Nullable String paging,
      String scope,
      List<PathRef> apis) {}

  public record QueryPage(List<QueryItem> items, int total, int page, int size) {}

  /** 오류 코드 한 줄 — 쓰는 경로 수는 계산 */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record ErrorCodeItem(
      UUID id,
      String no,
      int version,
      @JsonProperty("approved_version") @Nullable Integer approvedVersion,
      String state,
      String code,
      String http,
      String message,
      @Nullable String action,
      int apis) {}

  public record ErrorCodePage(List<ErrorCodeItem> items, int total, int page, int size) {}

  /** API 칸 하나 */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record FieldItem(
      UUID id,
      String no,
      String loc,
      @Nullable String status,
      String name,
      String type,
      boolean required,
      @Nullable String fmt,
      @Nullable String example,
      @Nullable String description,
      @JsonProperty("calc_rule") @Nullable String calcRule,
      @Nullable Ref source) {}

  /** 이 API가 낼 수 있는 오류 코드 하나 */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record ErrorRef(
      UUID id, String no, String code, String http, String message, @Nullable String action) {}

  /** 인터페이스 하나 — 본문(요청 · 응답 칸 · 오류 코드)과 짝 */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record InterfaceDetail(
      UUID id,
      String no,
      @Nullable String title,
      int version,
      @JsonProperty("approved_version") @Nullable Integer approvedVersion,
      String state,
      String method,
      String path,
      @Nullable String tag,
      @Nullable String summary,
      @Nullable String perm,
      @Nullable String paging,
      @Nullable String idem,
      @Nullable Ref module,
      @Nullable Ref container,
      List<Ref> pairs,
      List<FieldItem> fields,
      List<ErrorRef> errors) {}

  /** 이어진 기록 한 줄 — 상대 기록과 링크 종류 · 방향 */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record LinkItem(
      @JsonProperty("link_id") UUID linkId,
      @JsonProperty("link_kind") String linkKind,
      String direction,
      UUID id,
      String no,
      String kind,
      @Nullable String title,
      int version,
      String state) {}

  public record LinkPage(List<LinkItem> items, int total, int page, int size) {}
}
