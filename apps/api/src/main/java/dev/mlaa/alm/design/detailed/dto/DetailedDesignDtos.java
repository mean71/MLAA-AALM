package dev.mlaa.alm.design.detailed.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonProperty;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** 상세 설계 현황과 권한 매트릭스의 응답 — 기록의 지금 버전에서 조회 때 센다(저장하지 않는 값) */
public final class DetailedDesignDtos {

  private DetailedDesignDtos() {}

  /**
   * 상세 설계 현황 — 종류마다 기록 수와 살필 것의 수.
   *
   * @param programs 프로그램 설계 수
   * @param programsWithoutLocation 구현 위치(모듈 · 계층)가 비어 있는 프로그램 설계 수
   * @param stateMachines 상태 전이 수
   * @param states 상태 줄 수(지금 버전)
   * @param transitions 전이 줄 수(지금 버전)
   * @param unreachableStates 시작이 아닌데 들어오는 전이가 없는 상태 수
   * @param deadEndStates 끝이 아닌데 나가는 전이가 없는 상태 수
   * @param transitionsWithoutTest 시험 케이스와 이어지지 않은 상태 전이 기록의 전이 수
   * @param sequences 시퀀스 수
   * @param authzDesigns 권한 설계 수
   * @param checks 상태 전이 기록마다 살필 것
   */
  public record DetailedDesignSummary(
      int programs,
      @JsonProperty("programs_without_location") int programsWithoutLocation,
      @JsonProperty("state_machines") int stateMachines,
      int states,
      int transitions,
      @JsonProperty("unreachable_states") int unreachableStates,
      @JsonProperty("dead_end_states") int deadEndStates,
      @JsonProperty("transitions_without_test") int transitionsWithoutTest,
      int sequences,
      @JsonProperty("authz_designs") int authzDesigns,
      @JsonProperty("program_fields") List<DesignFieldFill> programFields,
      @JsonProperty("programs_tested") int programsTested,
      List<StateMachineCheck> checks) {}

  /**
   * 프로그램 설계의 칸 하나를 채운 기록 수.
   *
   * @param key 칸(맡은 일은 description)
   * @param label 칸 이름
   * @param filled 채운 프로그램 설계 수
   */
  public record DesignFieldFill(String key, String label, int filled) {}

  /**
   * 상태 전이 기록 하나의 살필 것.
   *
   * @param id 기록
   * @param states 상태 수
   * @param transitions 전이 수
   * @param unreachable 들어갈 수 없는 상태 이름
   * @param deadEnd 끝이 아닌데 나갈 수 없는 상태 이름
   * @param tested 시험 케이스와 이어졌는가
   */
  public record StateMachineCheck(
      UUID id,
      int states,
      int transitions,
      List<String> unreachable,
      @JsonProperty("dead_end") List<String> deadEnd,
      boolean tested) {}

  /**
   * 권한 매트릭스 — 권한 설계 기록 하나의 머리 · 역할 · 행위 · 셀과 수.
   *
   * @param design 권한 설계 기록의 머리(프로젝트에 권한 설계가 없으면 null)
   * @param designs 그 프로젝트의 권한 설계 기록(고르기)
   * @param roles 역할 줄 — 셀에서 센 예 · 조건 수를 붙임
   * @param actions 행위 줄 — 어느 역할에도 예 · 조건이 없는지 붙임
   * @param cells 셀 줄 — 줄이 없는 짝은 기본 거부
   * @param counts 수
   */
  public record AuthzMatrix(
      @Nullable AuthzHead design,
      List<AuthzDesignRef> designs,
      List<AuthzRole> roles,
      List<AuthzAction> actions,
      List<AuthzCell> cells,
      AuthzCounts counts) {}

  /**
   * 권한 설계 기록의 머리.
   *
   * @param state 초안 · 승인 · 승인 뒤 고침 · 폐기(계산)
   * @param system 대상 시스템(비면 null)
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record AuthzHead(
      UUID id,
      String no,
      @Nullable String title,
      int version,
      @JsonProperty("approved_version") @Nullable Integer approvedVersion,
      String state,
      @Nullable String system,
      @JsonProperty("record_version_at") OffsetDateTime at) {}

  /** 권한 설계 기록 고르기의 한 줄 */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record AuthzDesignRef(UUID id, String no, @Nullable String title) {}

  /** 역할 줄 — yes · conditional은 셀에서 센 값 */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record AuthzRole(
      @JsonProperty("role_id") String roleId,
      String name,
      @Nullable String scope,
      @Nullable String holder,
      @Nullable String duty,
      int yes,
      int conditional) {}

  /** 행위 줄 — noRole은 어느 역할의 셀도 예 · 조건이 아닌가(계산) */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record AuthzAction(
      @JsonProperty("action_id") String actionId,
      String name,
      @JsonProperty("human_only") boolean humanOnly,
      String agent,
      @JsonProperty("agent_rule") @Nullable String agentRule,
      @Nullable String basis,
      @JsonProperty("no_role") boolean noRole) {}

  /** 셀 줄 — 역할 「*」은 모든 역할 */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record AuthzCell(
      @JsonProperty("action_id") String actionId,
      @JsonProperty("role_id") String roleId,
      String value,
      @Nullable String rule,
      @Nullable String reason,
      @Nullable String basis) {}

  /** 권한 매트릭스의 수 — 빈 칸(줄 없음)은 세지 않는다 */
  public record AuthzCounts(
      int roles,
      int actions,
      int yes,
      int conditional,
      int no,
      @JsonProperty("no_role") int noRole) {}

  /** 기록 하나를 가리키는 번호와 이름 */
  public record ModuleSpecRef(UUID id, String no, String name) {}

  /** 모듈 아래의 공개 요소 */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record ModuleSpecPublic(
      UUID id,
      String no,
      String name,
      @JsonProperty("element_kind") String elementKind,
      @Nullable String folder) {}

  /** 틀의 계층 */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record ModuleSpecLayer(UUID id, String name, @Nullable String folder) {}

  /** 이 모듈의 API 한 줄 */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record ModuleSpecApi(
      UUID id, String no, String method, String path, @Nullable String permission) {}

  /** 이 모듈의 API가 낼 수 있는 오류 코드 */
  public record ModuleSpecError(UUID id, String no, String code, String http, String message) {}

  /** 프로그램 · API에서 테이블로 가는 「다룸」 연결 한 줄 */
  public record ModuleSpecTable(
      @JsonProperty("table_id") UUID tableId,
      @JsonProperty("table_no") String tableNo,
      @JsonProperty("table_name") String tableName,
      @JsonProperty("from_id") UUID fromId,
      @JsonProperty("from_no") String fromNo,
      @JsonProperty("from_kind") String fromKind,
      @JsonProperty("from_name") String fromName) {}

  /** 이 모듈의 프로그램 */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record ModuleSpecProgram(
      UUID id, String no, String name, @Nullable String kind, @Nullable String layer) {}

  /** 종류마다의 프로그램 수 */
  public record ModuleSpecKindCount(String kind, int count) {}

  /** 모듈 명세 — 저장하지 않고 조회 때 모은 한 장. 많아질 수 있는 목록은 50줄까지이고 전체 수를 함께 낸다 */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record ModuleSpec(
      UUID id,
      String no,
      String name,
      int version,
      String state,
      @Nullable String responsibility,
      @Nullable String spec,
      @Nullable String folder,
      @Nullable String group,
      @Nullable String container,
      @Nullable String frame,
      @JsonProperty("frame_version") @Nullable Integer frameVersion,
      @Nullable String layout,
      List<ModuleSpecLayer> layers,
      @JsonProperty("public_elements") List<ModuleSpecPublic> publicElements,
      List<ModuleSpecApi> apis,
      @JsonProperty("api_total") int apiTotal,
      List<ModuleSpecError> errors,
      @JsonProperty("error_total") int errorTotal,
      List<ModuleSpecTable> tables,
      @JsonProperty("table_total") int tableTotal,
      List<ModuleSpecProgram> programs,
      @JsonProperty("program_total") int programTotal,
      @JsonProperty("program_kinds") List<ModuleSpecKindCount> programKinds,
      @JsonProperty("prior_modules") List<ModuleSpecRef> priorModules,
      @JsonProperty("next_modules") List<ModuleSpecRef> nextModules) {}
}
